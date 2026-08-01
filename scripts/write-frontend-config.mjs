import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : fallback;
};

const stackName = option("--stack", "aws-study-vault-dev");
const region = option("--region", process.env.AWS_REGION ?? process.env.AWS_DEFAULT_REGION ?? "eu-north-1");
const output = execFileSync(
  "aws",
  [
    "cloudformation",
    "describe-stacks",
    "--stack-name",
    stackName,
    "--region",
    region,
    "--query",
    "Stacks[0].Outputs",
    "--output",
    "json",
  ],
  { encoding: "utf8" },
);

const values = Object.fromEntries(
  JSON.parse(output).map(({ OutputKey, OutputValue }) => [OutputKey, OutputValue]),
);
for (const key of ["ApiUrl", "UserPoolId", "UserPoolClientId"]) {
  if (!values[key]) throw new Error(`Stack output ${key} is missing.`);
}

const source = `# Generated from CloudFormation stack ${stackName}; do not commit.\nVITE_AWS_REGION=${region}\nVITE_USER_POOL_ID=${values.UserPoolId}\nVITE_USER_POOL_CLIENT_ID=${values.UserPoolClientId}\nVITE_API_URL=${values.ApiUrl}\n`;

const here = dirname(fileURLToPath(import.meta.url));
const target = resolve(here, "../frontend/.env.local");
writeFileSync(target, source, "utf8");
console.log(`Wrote ${target} from stack ${stackName} in ${region}.`);
