import { RegistryChangeAgent } from "./agent.ts";
const goal = process.argv.slice(2).join(" ");
if (!goal) {
  console.error('Usage: npm run review -- "NCT01234567"');
  process.exitCode = 1;
} else {
  try {
    console.log(
      JSON.stringify(await new RegistryChangeAgent().review({ goal }), null, 2),
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Review failed.");
    process.exitCode = 1;
  }
}
