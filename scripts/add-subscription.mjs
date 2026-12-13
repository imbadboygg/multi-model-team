#!/usr/bin/env node
import { main } from "../dist/add-subscription.mjs";

try {
  await main(process.argv.slice(2));
} catch {
  // Do not print arbitrary input, arguments, or validator errors.
  console.error("Subscription setup failed. Check the input and vault permissions, or run --help.");
  process.exitCode = 1;
}
