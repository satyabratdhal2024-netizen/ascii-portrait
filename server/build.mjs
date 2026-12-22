// Build a dependency-free Worker from the same files used by the local editor.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const names = ["index.html","server/view.html","style.css","portrait.js","animated-ascii.js","share.js"];
const routes = Object.fromEntries(names.map(name => {
  const path = name === "index.html" ? "/" : name === "server/view.html" ? "/v" : "/" + name;
  const type = name.endsWith(".html") ? "text/html" : name.endsWith(".css") ? "text/css" : "text/javascript";
  return [path, [type, read(name)]];
}));
mkdirSync("worker", { recursive: true });
writeFileSync("worker/index.js", read("server/api.mjs") + "\nconst routes = " + JSON.stringify(routes) + ";\n" + read("server/router.js"));
