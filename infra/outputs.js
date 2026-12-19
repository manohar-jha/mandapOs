// Read-only handoff. Use an approved AWS_PROFILE and region in the shell.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { publicConfig } from "./config.js";

const region = process.env.AWS_REGION || "ap-south-1";
function readStack(name) {
  const [stack] = JSON.parse(execFileSync("aws", [
    "cloudformation", "describe-stacks", "--stack-name", name, "--region", region,
    "--query", "Stacks", "--output", "json", "--no-cli-pager",
  ], {encoding:"utf8"}));
  if (!["CREATE_COMPLETE","UPDATE_COMPLETE"].includes(stack.StackStatus))
    throw Error("Check stack status before using its outputs.");
  return {
    outputs:Object.fromEntries(stack.Outputs.map(o=>[o.OutputKey,o.OutputValue])),
    params:Object.fromEntries((stack.Parameters || []).map(p=>[p.ParameterKey,p.ParameterValue])),
  };
}
const {outputs:app,params} = readStack("mandapos-demo");
const {outputs:id} = readStack("mandapos-identity-email");
if (params.EnableWeddingStorage !== "true" || params.JwtIssuer !== id.Issuer ||
    params.JwtAudience !== id.ClientId)
  throw Error("The gateway parameters must match the approved identity stack.");
const settings = {
  PlannerUrl:app.PlannerUrl, StorageUrl:app.StorageUrl, Callback:id.Callback,
  ClientId:id.ClientId, OAuthOrigin:id.OAuthOrigin, Issuer:id.Issuer,
  AccountAccess:id.AccountAccess,
};
const config = publicConfig(settings);
writeFileSync(".env.public-outputs.json",JSON.stringify(settings,null,2)+"\n");
console.log(JSON.stringify(config,null,2));
