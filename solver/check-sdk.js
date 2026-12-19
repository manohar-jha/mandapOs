// Standalone offline check for the SDK supplied by the Lambda runtime.
// Run with NODE_PATH pointing at an isolated SDK installation. Never send HTTP.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { sample } from "../shared/wedding.js";
import { handler } from "../dist/handler.cjs";
import { handler as source } from "./handler.js";

const load = createRequire(import.meta.url);
const { DynamoDB, GetItemCommand, PutItemCommand } = load("@aws-sdk/client-dynamodb");
process.env.WEDDINGS_TABLE = "fixture-table";
process.env.AWS_EC2_METADATA_DISABLED = "true";
const draft = {
  id: "fixture", coupleNames: "A & B", date: "2026-12-20", city: "Delhi",
  startMin: 660, venueId: "courtyard", guests: sample(), assignments: { G001: "T07" }, version: 0,
};
const event = data => ({
  requestContext: {
    http: { method: data ? "PUT" : "GET" },
    authorizer: { jwt: { claims: { iss: "https://example.org", sub: "fixture" } } },
  },
  rawPath: "/weddings/fixture", pathParameters: { id: "fixture" }, body: JSON.stringify(data),
});

for (const run of [source, handler]) {
  let item;
  DynamoDB.prototype.send = async command => {
    const request = command.input;
    assert.equal(request.TableName, "fixture-table");
    if (command instanceof GetItemCommand) {
      assert.deepEqual(request.Key, { id: { S: draft.id } });
      assert.equal(request.ConsistentRead, true);
      return { Item: item };
    }
    assert.ok(command instanceof PutItemCommand);
    if (item) {
      assert.equal(request.ConditionExpression, "#owner = :owner AND #version = :expected");
      assert.deepEqual(request.ExpressionAttributeNames, { "#owner": "owner", "#version": "version" });
      assert.deepEqual(request.ExpressionAttributeValues, { ":owner": item.owner, ":expected": item.version });
    } else assert.equal(request.ConditionExpression, "attribute_not_exists(id)");
    item = request.Item;
    return {};
  };
  assert.equal((await run(event())).statusCode, 404);
  for (const version of [0, 1]) {
    const edit = { ...draft, version, startMin: version ? 750 : 660 };
    const saved = await run(event(edit));
    assert.equal(saved.statusCode, 200);
    assert.deepEqual(JSON.parse(saved.body), { id: draft.id, version: version + 1 });
    assert.deepEqual(JSON.parse((await run(event())).body), { ...edit, version: version + 1 });
  }
}
console.log("Source and bundled SDK commands verified offline", load("@aws-sdk/client-dynamodb/package.json").version);
