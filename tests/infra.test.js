import { JSDOM, VirtualConsole } from "jsdom";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdtempSync, copyFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { sample, tables, forecast } from "../shared/wedding.js";

test("repeated builds produce identical deployable files and checksum manifest", t => {
  const files = ["index.html", "handler.cjs", "manifest.json"];
  const before = files.map(f => readFileSync("dist/" + f));
  const dir = mkdtempSync(join(tmpdir(), "mandapos-rebuild-"));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  execFileSync(process.execPath, ["build.js"], {
    env: {...process.env, MANDAPOS_BUILD_DIR: dir},
  });
  files.forEach((f, i) => assert.deepEqual(readFileSync(join(dir, f)), before[i]));
  const manifest = JSON.parse(before[2]);
  for (const [file, hash] of Object.entries(manifest.files))
    assert.equal(createHash("sha256").update(readFileSync("dist/" + file)).digest("hex"), hash);
});

test("isolated Lambda bundle serves offline HTML and emits anonymous structured metrics", () => {
  const dir = mkdtempSync(join(tmpdir(), "mandapos-bundle-"));
  try {
    for (const f of ["handler.cjs", "index.html"]) copyFileSync("dist/" + f, join(dir, f));
    const payload = {guests: sample(), tables, sunMinutesByTable: forecast(660)};
    const program = `
      const assert = require('node:assert/strict');
      const {handler} = require('./handler.cjs');
      (async () => {
        const page = await handler({requestContext:{http:{method:'GET'}}, rawPath:'/'});
        assert.equal(page.statusCode, 200);
        assert.match(page.headers['content-type'], /text\\/html/);
        assert.match(page.body, /MandapOS/);
        const result = await handler({requestContext:{http:{method:'POST'}}, rawPath:'/optimize', body: ${JSON.stringify(JSON.stringify(payload))}});
        assert.equal(result.statusCode, 200);
        const data = JSON.parse(result.body);
        assert.equal(data.assignments.G001, 'T07');
        assert.equal(data.metrics.MatchedAfter, 64);
        assert.equal((await handler({body:'invalid'})).statusCode, 400);
      })().catch(e => {console.error(e); process.exitCode = 1;});`;
    const stdout = execFileSync(process.execPath, ["-e", program], {cwd: dir, encoding: "utf8", env: {...process.env, NODE_PATH: ""}});
    const records = stdout.trim().split("\n").map(line => JSON.parse(line));
    const emf = records.find(row => row._aws);
    assert.equal(emf._aws.CloudWatchMetrics[0].Namespace, "MandapOS");
    assert.deepEqual(emf._aws.CloudWatchMetrics[0].Dimensions, [["service"]]);
    assert.deepEqual(emf._aws.CloudWatchMetrics[0].Metrics.map(m => m.Name).sort(), ["SolveTime", "GuestsMoved", "UnresolvedPlans", "MatchedBefore", "MatchedAfter"].sort());
    assert.ok(records.some(row => row.message === "Seating run"));
    for (const g of payload.guests) {
      assert.ok(!stdout.includes(g.name));
      assert.ok(!stdout.includes(g.familyId));
      assert.ok(!stdout.includes(g.id));
    }
    const html = readFileSync(join(dir, "index.html"), "utf8");
    assert.doesNotMatch(html, /<script[^>]+src=/i);
    assert.doesNotMatch(html, /<link[^>]+(?:stylesheet|preload)/i);
    assert.doesNotMatch(html, /url\(\s*["']?https?:/i);
    assert.match(html, /data:font\/woff2;base64,/);
    assert.match(html, /<template id="credits">/);
    assert.doesNotMatch(html, /\/\*(CSS|JS)\*\//);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

// Parse CloudFormation intrinsics rather than searching YAML strings.
import { parse } from "yaml";
const tags = [
  ["!Ref", "scalar", "Ref"], ["!Sub", "scalar", "Fn::Sub"],
  ["!GetAtt", "scalar", "Fn::GetAtt"],
  ["!And", "seq", "Fn::And"], ["!Not", "seq", "Fn::Not"],
  ["!Equals", "seq", "Fn::Equals"],
].map(([tag, collection, key]) => ({
  tag,
  ...(collection === "seq" ? {collection: "seq"} : {}),
  resolve: value => ({[key]: collection === "seq" ? value.toJSON() : value}),
}));
const sam = parse(readFileSync("template.yaml", "utf8"), {customTags: tags});
function evaluate(value, params) {
  if (Array.isArray(value)) return value.map(v => evaluate(v, params));
  if (value && typeof value === "object") {
    if ("Ref" in value) return params[value.Ref];
    if ("Fn::Equals" in value) {const [a, b] = evaluate(value["Fn::Equals"], params); return a === b;}
    if ("Fn::Not" in value) return !evaluate(value["Fn::Not"][0], params);
    if ("Fn::And" in value) return evaluate(value["Fn::And"], params).every(Boolean);
    throw Error("Unknown condition expression");
  }
  return value;
}

test("storage resources stay off unless explicitly enabled with issuer and audience", () => {
  assert.equal(sam.Parameters.EnableWeddingStorage.Default, "false");
  for (const enabled of ["false", "true"]) for (const issuer of ["", "https://issuer.example"]) for (const audience of ["", "planner"]) {
    assert.equal(evaluate(sam.Conditions.StorageEnabled, {EnableWeddingStorage: enabled, JwtIssuer: issuer, JwtAudience: audience}), enabled === "true" && !!issuer && !!audience);
  }
  for (const resource of ["WeddingsTable", "StorageApi", "WeddingStorage", "StorageLogs"])
    assert.equal(sam.Resources[resource].Condition, "StorageEnabled");
  assert.equal(sam.Outputs.StorageUrl.Condition, "StorageEnabled");
});

test("SAM isolates JWT storage routes and table permissions from the public demo", () => {
  const r = sam.Resources;
  for (const name of ["Planner", "WeddingStorage"]) {
    const f = r[name].Properties;
    assert.equal(f.Runtime, "nodejs22.x");
    assert.equal(f.CodeUri, "dist/");
    assert.equal(f.Handler, "handler.handler");
    assert.equal(f.Timeout, 10);
  }
  const publicFunction = r.Planner.Properties;
  assert.equal(publicFunction.Environment, undefined);
  assert.equal(publicFunction.Policies, undefined);
  assert.deepEqual(Object.values(publicFunction.Events).map(e => [e.Properties.Method, e.Properties.Path]), [["GET", "/"], ["POST", "/optimize"]]);
  const storage = r.WeddingStorage.Properties;
  assert.deepEqual(storage.Environment.Variables.WEDDINGS_TABLE, {Ref: "WeddingsTable"});
  const policy = storage.Policies[0].Statement[0];
  assert.deepEqual(policy.Action, ["dynamodb:GetItem", "dynamodb:PutItem"]);
  assert.deepEqual(policy.Resource, {"Fn::GetAtt": "WeddingsTable.Arn"});
  assert.equal(policy.Effect, "Allow");
  assert.deepEqual(Object.values(storage.Events).map(e => [e.Properties.Method, e.Properties.Path]), [["GET", "/weddings/{id}"], ["PUT", "/weddings/{id}"]]);
  for (const event of Object.values(storage.Events)) {
    assert.deepEqual(event.Properties.ApiId, {Ref: "StorageApi"});
    assert.equal(event.Properties.Auth, undefined); // Cannot bypass default authorizer.
  }
  const auth = r.StorageApi.Properties.Auth;
  assert.equal(auth.DefaultAuthorizer, "WeddingJwt");
  assert.deepEqual(auth.Authorizers.WeddingJwt, {IdentitySource: "$request.header.Authorization", AuthorizationScopes: ["mandapos/weddings"], JwtConfiguration: {issuer: {Ref: "JwtIssuer"}, audience: [{Ref: "JwtAudience"}]}});
  const table = r.WeddingsTable.Properties;
  assert.equal(table.BillingMode, "PAY_PER_REQUEST");
  assert.deepEqual(table.KeySchema, [{AttributeName: "id", KeyType: "HASH"}]);
  assert.deepEqual(table.AttributeDefinitions, [{AttributeName: "id", AttributeType: "S"}]);
  assert.equal(table.SSESpecification.SSEEnabled, true);
  for (const name of ["PlannerLogs", "StorageLogs"]) assert.equal(r[name].Properties.RetentionInDays, 7);
});

test("standalone HTML reviews offline, exports applied seats and restores a browser copy", async t => {
  const errors = [], requests = [], copies = new Map();
  const console = new VirtualConsole();
  console.on("jsdomError", error => errors.push(error.message));
  const html = readFileSync("dist/index.html", "utf8");
  // Synthetic document with no HTTP origin or external resource loading.
  const { window } = new JSDOM(html, { runScripts: "outside-only", virtualConsole: console });
  window.scrollTo = () => {}; // jsdom has no viewport for tab navigation.
  t.after(() => window.close());
  const doc = window.document;
  const byId = id => doc.getElementById(id);
  const click = id => byId(id).click();
  window.fetch = url => {
    requests.push(url);
    throw Error("Unexpected network access");
  };
  window.ResizeObserver = class { observe() {} };
  window.HTMLCanvasElement.prototype.getContext = () => null;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  Object.defineProperty(window, "localStorage", { value: {
    setItem(key, value) { copies.set(key, value); this[key] = value; },
    getItem(key) { return copies.get(key); },
  }});
  let csv, filename;
  window.Blob = Blob;
  window.URL.createObjectURL = blob => {
    csv = blob;
    return "blob:fixture";
  };
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function () { filename = this.download; };
  window.eval(doc.querySelector("script").textContent);
  assert.match(byId("mode").textContent, /Offline solver/);
  assert.ok(byId("scene").classList.contains("flat"));
  assert.match(byId("info").textContent, /Table 07.*60 min sun.*Dadi/s);
  click("delay");
  doc.querySelector('nav [data-page="impact"]').click();
  for (const [mode, moved, together, met] of [
    ["minimumDisruption", 33, 4, 64],
    ["maximumComfort", 52, 5, 64],
    ["familyFirst", 65, 20, 62],
    ["balanced", 37, 7, 64],
  ]) {
    const radio = doc.querySelector('#priorities input[value="' + mode + '"]');
    radio.click();
    const stats = Array.from(doc.querySelectorAll(".metrics section strong"), el => el.textContent);
    assert.deepEqual(stats, [met + " of 64", String(moved), "5 / 5", together + " / 20"]);
    click("opt");
    assert.equal(byId("content").querySelector(".strategy").textContent,
      radio.labels[0].querySelector("b").textContent);
    assert.ok(byId("content").textContent.includes(moved + " guests change tables"));
    click("cancel");
  }
  doc.querySelector('nav [data-page="venue"]').click();
  click("opt");
  assert.match(byId("content").textContent, /Balanced.*64 of 64.*37 guests change tables/s);
  click("cancel");
  assert.match(byId("info").textContent, /Table 07.*0 min sun.*Dadi/s);
  assert.equal(doc.querySelector("#scene + .moveBar").hidden, true);
  click("export");
  assert.match(await csv.text(), /"Dadi".*"Table 07","12:30 PM","0","Needs review"/);
  click("opt");
  click("apply");
  assert.match(byId("info").textContent, /Table 02.*Dadi/s);
  assert.equal(doc.querySelector("#scene + .moveBar span").textContent, "37 moved");
  click("export");
  assert.equal(filename, "MandapOS-seating.csv");
  const rows = (await csv.text()).split("\r\n");
  assert.equal(rows.length, 101);
  assert.match(rows[1], /"Dadi","Sharma"/);
  assert.match(rows[2], /"Dada","Sharma"/);
  assert.match(rows[1], /"Dadi".*"Table 02","12:30 PM","60","Optimized"/);
  click("store");
  assert.equal(byId("network"), null);
  click("local");
  click("later");
  assert.equal(byId("clock").textContent, "12:45 PM");
  assert.equal(doc.querySelector("#scene + .moveBar").hidden, true);
  click("open");
  doc.querySelector(".saved").click();
  assert.equal(byId("clock").textContent, "12:30 PM");
  assert.match(byId("info").textContent, /Table 02.*Dadi/s);
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
});

test("planner GET and PUT match SAM storage routes using a local versioned fixture", async t => {
  const { remote, defaults } = await import("../app/planner.js");
  const storage = sam.Resources.WeddingStorage.Properties;
  const routes = Object.values(storage.Events).map(event => event.Properties);
  const wedding = {
    ...defaults, id: "fixture-1", startMin: 660, guests: sample(), assignments: {},
  };
  // Model only the agreed HTTP responses. No cloud client or backend is loaded.
  const records = new Map();
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const route = routes.find(r => r.Method === options.method &&
      r.Path.replace("{id}", wedding.id) === url);
    assert.ok(route, "Missing storage route for " + options.method + " " + url);
    calls.push(route.Method);
    const current = records.get(wedding.id);
    if (route.Method === "GET")
      return current ? Response.json(current) : new Response(null, {status: 404});
    const body = JSON.parse(options.body);
    assert.equal(body.id, wedding.id);
    if (body.version !== (current?.version ?? 0))
      return new Response(null, {status: 409});
    const version = body.version + 1;
    records.set(body.id, {...body, version});
    return Response.json({id: body.id, version});
  });
  await assert.rejects(remote(wedding.id), /unavailable/);
  assert.deepEqual(await remote(wedding.id, wedding), {id: wedding.id, version: 1});
  const saved = await remote(wedding.id);
  assert.deepEqual(saved, {...wedding, version: 1});
  const edits = [750, 780].map(startMin => ({...saved, startMin}));
  const originalEdits = structuredClone(edits);
  const results = await Promise.allSettled(edits.map(doc => remote(doc.id, doc)));
  const winner = results.findIndex(r => r.status === "fulfilled");
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  assert.match(results[1 - winner].reason.message, /newer/);
  assert.deepEqual(await remote(wedding.id), {...edits[winner], version: 2});
  assert.deepEqual(edits, originalEdits);
  assert.deepEqual(calls, ["GET", "PUT", "GET", "PUT", "PUT", "GET"]);
});

test("isolated bundle signs SDK requests only to a loopback DynamoDB fixture", t => {
  const dir = mkdtempSync(join(tmpdir(), "mandapos-sdk-"));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  copyFileSync("dist/handler.cjs", join(dir,"handler.cjs"));
  const program = `
    const assert = require("node:assert/strict");
    const http = require("node:http");
    const {handler} = require("./handler.cjs");
    const draft = {id:"fixture", coupleNames:"Alice & Bob", city:"Delhi", date:"2026-12-20",
      startMin:660, venueId:"courtyard", guests:[], assignments:{}, version:0};
    let item;
    const db = http.createServer(async (req,res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      const data = JSON.parse(body);
      assert.equal(data.TableName,"fixture-table");
      assert.match(req.headers.authorization,/^AWS4-HMAC-SHA256/);
      if (req.headers["x-amz-target"].endsWith(".GetItem")) {
        assert.equal(data.ConsistentRead,true);
        return res.end(JSON.stringify({Item:item}));
      }
      const vals = data.ExpressionAttributeValues;
      if (item && (!vals || vals[":owner"].S !== item.owner.S || vals[":expected"].N !== item.version.N)) {
        res.statusCode = 400;
        return res.end(JSON.stringify({__type:"ConditionalCheckFailedException"}));
      }
      assert.equal(data.ConditionExpression,item ? "#owner = :owner AND #version = :expected" : "attribute_not_exists(id)");
      item = data.Item;
      res.end("{}");
    });
    db.listen(0,"127.0.0.1",async () => {
      try {
        process.env.AWS_ENDPOINT_URL_DYNAMODB = "http://127.0.0.1:"+db.address().port;
        const call = async (sub,version) => (await handler({rawPath:"/weddings/fixture",
          requestContext:{http:{method:version == null ? "GET":"PUT"},
          authorizer:{jwt:{claims:{iss:"https://issuer.example",sub}}}},
          body:JSON.stringify({...draft,version})})).statusCode;
        assert.equal(await call(null),401);
        assert.equal(await call("a",0),200);
        assert.equal(await call("a"),200);
        assert.equal(await call("b"),404);
        assert.equal(await call("b",1),409);
        assert.equal(await call("a",1),200);
        assert.equal(await call("a",1),409);
      } finally { db.close(); }
    });
  `;
  const out = execFileSync(process.execPath, ["-e",program], {cwd:dir, timeout:15000, encoding:"utf8",
    env:{SystemRoot:process.env.SystemRoot, HOME:dir, USERPROFILE:dir, AWS_REGION:"ap-south-1",
      AWS_EC2_METADATA_DISABLED:"true", WEDDINGS_TABLE:"fixture-table",
      AWS_ACCESS_KEY_ID:"fixture", AWS_SECRET_ACCESS_KEY:"fixture"}});
  assert.equal(out.trim(),"");
});

import { publicConfig } from "../infra/config.js";

test("private API scopes, CORS and Cognito code client agree", () => {
  const api = sam.Resources.StorageApi.Properties;
  assert.deepEqual(api.CorsConfiguration.AllowOrigins, [
    {"Fn::Sub":"https://${PlannerApi}.execute-api.${AWS::Region}.${AWS::URLSuffix}"},
  ]);
  assert.deepEqual(api.CorsConfiguration.AllowMethods, ["GET","PUT","OPTIONS"]);
  assert.deepEqual(api.CorsConfiguration.AllowHeaders, ["Authorization","Content-Type"]);
  const id = parse(readFileSync("infra/identity.yaml","utf8"), {customTags:tags}).Resources;
  const client = id.BrowserClient.Properties;
  assert.equal(id.Pool.Properties.AdminCreateUserConfig.AllowAdminCreateUserOnly,false);
  assert.equal(id.Pool.Properties.Schema.find(a => a.Name === "email")?.Required, true);
  assert.deepEqual(id.Pool.Properties.AutoVerifiedAttributes, ["email"]);
  assert.deepEqual(id.Pool.Properties.AccountRecoverySetting.RecoveryMechanisms,
    [{Name: "verified_email", Priority: 1}]);
  assert.equal(client.PreventUserExistenceErrors, "ENABLED");
  assert.equal(client.GenerateSecret,false);
  assert.deepEqual(client.CallbackURLs,[{Ref:"PlannerUrl"}]);
  assert.deepEqual(client.AllowedOAuthFlows,["code"]);
  const scope = id.Weddings.Properties.Identifier + "/" + id.Weddings.Properties.Scopes[0].ScopeName;
  assert.deepEqual(api.Auth.Authorizers.WeddingJwt.AuthorizationScopes,[scope]);
  assert.deepEqual(client.AllowedOAuthScopes,["openid",scope]);
});

test("hosted build exposes account choices and keeps offline settings separate", async t => {
  const dir = mkdtempSync(join(tmpdir(),"mandapos-hosted-"));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const fixture = {
    ClientId:"fictionalclient123", PlannerUrl:"https://demo.execute-api.ap-south-1.amazonaws.com/",
    StorageUrl:"https://private.execute-api.ap-south-1.amazonaws.com",
    OAuthOrigin:"https://mandapos-000000000000-ap-south-1.auth.ap-south-1.amazoncognito.com",
    Issuer:"https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_demo",
    Unrelated:"never-include-this-setting",
  };
  fixture.Callback = fixture.PlannerUrl;
  assert.equal(publicConfig(fixture).signupUrl, undefined);
  fixture.AccountAccess = "email-code";
  assert.equal(publicConfig(fixture).signupUrl, fixture.OAuthOrigin + "/signup");
  assert.equal(publicConfig(fixture).recoveryUrl, fixture.OAuthOrigin + "/forgotPassword");
  for (const bad of [{Callback:"https://evil.example/"},{ClientId:"x?y"},{StorageUrl:fixture.StorageUrl+"/path"},
    {OAuthOrigin:"https://evil.example"},{Issuer:"https://evil.example"}])
    assert.throws(()=>publicConfig({...fixture,...bad}));
  const settings = join(dir,"settings.json");

  writeFileSync(settings,JSON.stringify(fixture));
  execFileSync(process.execPath,["build.js"],{env:{...process.env, MANDAPOS_BUILD_DIR:dir, MANDAPOS_PUBLIC_OUTPUTS:settings}});
  const html = readFileSync(join(dir,"index.html"),"utf8");
  for (const value of Object.values(publicConfig(fixture))) assert.ok(html.includes(value));
  assert.ok(!html.includes(fixture.Unrelated));
  assert.ok(!readFileSync("dist/index.html","utf8").includes(fixture.ClientId));
  const {window} = new JSDOM(html, {
    runScripts: "outside-only", url:fixture.PlannerUrl, virtualConsole:new VirtualConsole(),
  });
  t.after(() => window.close());
  window.ResizeObserver = class { observe() {} };
  window.HTMLCanvasElement.prototype.getContext = () => null;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new window.Event("close"));
  };
  window.TextEncoder = TextEncoder;
  Object.defineProperty(window, "crypto", { value: globalThis.crypto });
  const el = id => window.document.getElementById(id);
  window.eval(window.document.querySelector("script").textContent);
  el("later").click();
  el("account").click();
  assert.ok(el("accountDialog").open);
  assert.equal(el("startSignup").hidden, false);
  assert.equal(el("startRecovery").hidden, false);
  window.open = () => null;
  await el("startLogin").onclick();
  assert.match(el("accountMessage").textContent, /Allow pop-ups/);
  el("stayGuest").click();
  assert.equal(el("accountDialog").open, false);
  el("store").click();
  el("storageAccount").click();
  for (const [id, path] of [["startSignup","/signup"],["startRecovery","/forgotPassword"],["startLogin","/oauth2/authorize"]]) {
    let target;
    const popup = {close(){}, location:{replace(url){
      target = new URL(url);
      window.dispatchEvent(new window.MessageEvent("message", {
        origin:window.location.origin, source:popup, data:{state:target.searchParams.get("state"),code:null},
      }));
    }}};
    window.open = () => popup;
    await el(id).onclick();
    assert.equal(target.origin, fixture.OAuthOrigin);
    assert.equal(target.pathname, path);
    assert.equal(target.searchParams.get("code_challenge_method"), "S256");
    assert.equal(target.searchParams.get("redirect_uri"), fixture.PlannerUrl);
    assert.match(el("accountMessage").textContent, /still a guest/);
  }
  el("stayGuest").click();
  assert.ok(el("local"));
  assert.equal(el("network"), null);
  assert.equal(el("range").value, "675");
  assert.equal(el("status").textContent, "Unsaved changes");
});

test("stack handoff checks issuer and audience and exports public fields only", t => {
  const dir = mkdtempSync(join(tmpdir(),"mandapos-handoff-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const code = `
    import cp from "node:child_process";
    import {syncBuiltinESMExports} from "node:module";
    const Callback = "https://demo.execute-api.ap-south-1.amazonaws.com/";
    const Issuer = "https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_demo";
    cp.execFileSync = (command,args) => {
      if (command !== "aws" || args[1] !== "describe-stacks") throw Error("Unexpected command");
      const fields = args.includes("mandapos-demo")
        ? {PlannerUrl:Callback,StorageUrl:"https://private.execute-api.ap-south-1.amazonaws.com"}
        : {Issuer,Callback,ClientId:"abc123",OAuthOrigin:"https://mandapos-000000000000-ap-south-1.auth.ap-south-1.amazoncognito.com"};
      return JSON.stringify([{StackStatus:"CREATE_COMPLETE",
        Outputs:Object.entries({...fields,Extra:"not-for-export"}).map(([OutputKey,OutputValue])=>({OutputKey,OutputValue})),
        Parameters:Object.entries({EnableWeddingStorage:"true",JwtIssuer:Issuer,JwtAudience:process.argv[1]})
          .map(([ParameterKey,ParameterValue])=>({ParameterKey,ParameterValue}))}]);
    };
    syncBuiltinESMExports();
    await import("${new URL('../infra/outputs.js',import.meta.url).href}");
  `;
  const run = audience => execFileSync(process.execPath,["--input-type=module","-e",code,audience],
    {cwd:dir,encoding:"utf8",stdio:"pipe"});
  assert.throws(()=>run("wrong"), /gateway parameters/);
  const printed = JSON.parse(run("abc123"));
  const saved = JSON.parse(readFileSync(join(dir,".env.public-outputs.json"),"utf8"));
  assert.equal(saved.Extra,undefined);
  assert.deepEqual(printed,publicConfig(saved));
});
