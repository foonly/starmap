import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath, URL } from "node:url";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

const DATA_DIR = fileURLToPath(new URL("./src/data", import.meta.url));

function saveDataPlugin() {
	return {
		name: "starmap-save-data",
		configureServer(server) {
			server.middlewares.use("/__save-data", (req, res, next) => {
				if (req.method !== "POST") return next();

				let body = "";
				let size = 0;
				const MAX_BYTES = 10 * 1024 * 1024;

				req.on("data", (chunk) => {
					size += chunk.length;
					if (size > MAX_BYTES) {
						res.statusCode = 413;
						res.setHeader("Content-Type", "application/json");
						res.end(JSON.stringify({ ok: false, error: "Payload too large" }));
						req.destroy();
						return;
					}
					body += chunk;
				});

				req.on("end", async () => {
					try {
						const payload = JSON.parse(body);
						if (
							!Array.isArray(payload?.systems) ||
							!Array.isArray(payload?.connections) ||
							!Array.isArray(payload?.factions)
						) {
							res.statusCode = 400;
							res.setHeader("Content-Type", "application/json");
							res.end(
								JSON.stringify({
									ok: false,
									error: "Expected systems, connections, and factions arrays",
								}),
							);
							return;
						}

						await Promise.all([
							writeFile(
								join(DATA_DIR, "systems.json"),
								`${JSON.stringify(payload.systems, null, "\t")}\n`,
								"utf8",
							),
							writeFile(
								join(DATA_DIR, "connections.json"),
								`${JSON.stringify(payload.connections, null, "\t")}\n`,
								"utf8",
							),
							writeFile(
								join(DATA_DIR, "factions.json"),
								`${JSON.stringify(payload.factions, null, "\t")}\n`,
								"utf8",
							),
						]);

						res.statusCode = 200;
						res.setHeader("Content-Type", "application/json");
						res.end(JSON.stringify({ ok: true }));
					} catch (err) {
						res.statusCode = 500;
						res.setHeader("Content-Type", "application/json");
						res.end(
							JSON.stringify({
								ok: false,
								error: err?.message || "Failed to save data",
							}),
						);
					}
				});
			});
		},
	};
}

export default defineConfig({
	plugins: [vue(), saveDataPlugin()],
	server: {
		port: 5183,
		strictPort: true,
	},
	resolve: {
		alias: {
			"@": fileURLToPath(new URL("./src", import.meta.url)),
		},
	},
});
