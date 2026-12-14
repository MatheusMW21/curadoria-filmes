import { parseConfig } from "./config.js";

const config = parseConfig(process.env);

console.log(`Curador starting on port ${String(config.PORT)}`);
