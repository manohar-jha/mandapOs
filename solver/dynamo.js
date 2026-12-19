import { createRequire } from "node:module";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { repository, StorageError } from "./repository.js";

let client;
function runtimeClient() {
  // Storage Lambda only. Use the Node 22 runtime SDK until Person 3 pins
  // @aws-sdk/client-dynamodb in the build and switches to a static import.
  const load = createRequire(typeof __filename === "string"
    ? __filename : resolve("package.json"));
  const { DynamoDB } = load("@aws-sdk/client-dynamodb");
  return client ??= new DynamoDB({});
}

export function cloudRepository(event, table = process.env.WEDDINGS_TABLE, db) {
  if (!table) throw new StorageError(404);
  const claims = event.requestContext?.authorizer?.jwt?.claims;
  if (![claims?.iss, claims?.sub].every(v => typeof v === "string" && v.trim()))
    throw new StorageError(401);
  const owner = createHash("sha256")
    .update(JSON.stringify([claims.iss, claims.sub])).digest("hex");
  db ??= runtimeClient();
  return repository({
    async read(id) {
      const { Item } = await db.getItem({
        TableName: table, Key: { id: { S: id } }, ConsistentRead: true,
      });
      if (Item?.owner?.S !== owner) return;
      return JSON.parse(Item.document.S);
    },
    async write(data, expected) {
      const condition = expected === 0
        ? { ConditionExpression: "attribute_not_exists(id)" }
        : {
            ConditionExpression: "#owner = :owner AND #version = :expected",
            ExpressionAttributeNames: { "#owner": "owner", "#version": "version" },
            ExpressionAttributeValues: {
              ":owner": { S: owner }, ":expected": { N: String(expected) },
            },
          };
      try {
        await db.putItem({
          TableName: table,
          Item: {
            id: { S: data.id }, owner: { S: owner },
            version: { N: String(data.version) }, document: { S: JSON.stringify(data) },
          },
          ...condition,
        });
      } catch (error) {
        if (error.name === "ConditionalCheckFailedException") throw new StorageError(409);
        throw error;
      }
    },
  });
}
