import z from "@deepseek-ai/schemastery";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
// src/shared.ts
/**
* Constants shared by the Host plugin, its HTTP test route, and the browser settings page.
* The client bundle inlines this module at build time, so no runtime cross-half import exists.
*/
/** Default SiYuan MCP endpoint (SiYuan's built-in streamable HTTP MCP server). */
const DEFAULT_URL = "http://127.0.0.1:6806/mcp";
/** MCP server name registered with the shared MCP manager; also the settings namespace. */
const SERVER_NAME = "siyuan";
/** Credential reference holding the optional SiYuan API token; the manager expands it in the Authorization header. */
const TOKEN_REF = "SIYUAN_API_TOKEN";
/** Host fetch route used by the settings page's "Test connection" action. */
const TEST_ROUTE = "/api/dsh-siyuan-connector/test";
const LOOPBACK_HOSTS = /* @__PURE__ */ new Set([
	"localhost",
	"127.0.0.1",
	"[::1]"
]);
const LEGAL_TOKEN = /^[!-~]+$/;
/**
* Validate a SiYuan MCP endpoint: HTTPS anywhere, or plain HTTP on a loopback host, with no credentials, query, or
* fragment, and a path ending in `/mcp`.
* @param value - candidate endpoint text.
* @returns the parsed endpoint, or undefined when refused.
*/
function parseEndpointUrl(value) {
	const trimmed = value.trim();
	if (trimmed === "" || trimmed.length > 2048) return void 0;
	let endpoint;
	try {
		endpoint = new URL(trimmed);
	} catch {
		return;
	}
	if (!(endpoint.protocol === "https:" || endpoint.protocol === "http:" && LOOPBACK_HOSTS.has(endpoint.hostname)) || endpoint.username !== "" || endpoint.password !== "" || endpoint.search !== "" || endpoint.hash !== "" || !endpoint.pathname.endsWith("/mcp")) return;
	return endpoint;
}
/**
* Trim and validate an optional API token.
* @param raw - token text supplied by the settings page or the credential store.
* @returns the trimmed token (`''` means unauthenticated), or undefined when invalid.
*/
function normalizeTokenValue(raw) {
	const token = raw.trim();
	if (token.length > 4096 || token !== "" && !LEGAL_TOKEN.test(token)) return void 0;
	return token;
}
// package.json
var name$1 = "dsh-siyuan-connector";
var version = "0.6.0";
// src/siyuan.ts
/**
* SiYuan MCP endpoint validation and live connection probing. The manager owns the real MCP connection; this probe
* only answers the settings page's "Test connection" action with what SiYuan currently exposes.
*/
const PROBE_TIMEOUT_MS = 15e3;
const SESSION_CLOSE_TIMEOUT_MS = 2e3;
/** Failure carrying a settings-page error code. */
var SiYuanError = class extends Error {
	/** Error code the settings page maps to localized copy. */
	code;
	/**
	* @param message - diagnostic text returned to the Host log and route reply.
	* @param code - settings-page error code.
	*/
	constructor(message, code = "unavailable") {
		super(message);
		this.name = "SiYuanError";
		this.code = code;
	}
};
/**
* Validate a SiYuan MCP endpoint: HTTPS anywhere, or plain HTTP on a loopback host, with no credentials, query, or
* fragment, and a path ending in `/mcp`.
* @param value - candidate endpoint text.
* @returns the parsed endpoint.
* @throws {SiYuanError} with code `invalidURL` when the address is refused.
*/
function parseEndpoint(value) {
	const endpoint = parseEndpointUrl(value);
	if (endpoint === void 0) throw new SiYuanError("Use an HTTPS or local loopback HTTP SiYuan URL ending in /mcp, without credentials, query or fragment.", "invalidURL");
	return endpoint;
}
/**
* Trim and validate an API token. SiYuan's API token is optional: an empty token means requests go out without an
* Authorization header, which SiYuan accepts when no API token is set in its Authentication settings.
* @param raw - token text supplied by the settings page or the credential store.
* @returns the trimmed token, or `''` for an unauthenticated connection.
* @throws {SiYuanError} with code `invalidToken`.
*/
function normalizeToken(raw) {
	const token = normalizeTokenValue(raw);
	if (token === void 0) throw new SiYuanError("Enter a valid SiYuan API token.", "invalidToken");
	return token;
}
/**
* Connect to SiYuan's MCP endpoint and list the tools it exposes.
* @param options - endpoint URL, optional API token (empty connects without Authorization), and optional caller signal.
* @returns the server version, when reported, and the number of exposed tools.
* @throws {SiYuanError} mapping authorization, timeout, reachability, and empty-catalog failures.
*/
async function testConnection(options) {
	const endpoint = parseEndpoint(options.url);
	const token = normalizeToken(options.token);
	const callerSignal = options.signal;
	callerSignal?.throwIfAborted();
	const deadline = AbortSignal.timeout(PROBE_TIMEOUT_MS);
	const signal = callerSignal === void 0 ? deadline : AbortSignal.any([deadline, callerSignal]);
	let denied = false;
	const transport = new StreamableHTTPClientTransport(endpoint, {
		requestInit: token === "" ? {} : { headers: { Authorization: `Token ${token}` } },
		redirectPolicy: "follow",
		async fetch(input, init) {
			const limit = init?.method === "DELETE" ? AbortSignal.timeout(SESSION_CLOSE_TIMEOUT_MS) : signal;
			const requestSignal = init?.signal == null ? limit : AbortSignal.any([limit, init.signal]);
			const response = await fetch(input, {
				...init,
				signal: requestSignal,
				redirect: "error"
			});
			denied ||= response.status === 401 || response.status === 403;
			return response;
		}
	});
	const client = new Client({
		name: name$1,
		version
	}, { versionNegotiation: { mode: "auto" } });
	try {
		await client.connect(transport, { signal });
		const tools = /* @__PURE__ */ new Set();
		const seenCursors = /* @__PURE__ */ new Set();
		let cursor;
		do {
			const page = await client.listTools(cursor === void 0 ? void 0 : { cursor }, { signal });
			for (const tool of page.tools) tools.add(tool.name);
			cursor = page.nextCursor;
			if (cursor !== void 0) {
				if (seenCursors.has(cursor)) throw new SiYuanError("SiYuan repeated an MCP tools page.");
				seenCursors.add(cursor);
			}
		} while (cursor !== void 0);
		if (tools.size === 0) throw new SiYuanError("Connected to SiYuan, but no MCP tools are exposed. Expose at least one tool in SiYuan's MCP settings.", "noExposedTools");
		const version = client.getServerVersion()?.version;
		return version === void 0 ? { toolCount: tools.size } : {
			version,
			toolCount: tools.size
		};
	} catch (error) {
		callerSignal?.throwIfAborted();
		if (error instanceof SiYuanError) throw error;
		if (denied) throw new SiYuanError("SiYuan denied access. Check the API token and workspace access.", "denied");
		if (deadline.aborted) throw new SiYuanError("The SiYuan connection timed out.", "timeout");
		throw new SiYuanError("Could not reach SiYuan. Check that it is running and verify the MCP URL.", "unreachable");
	} finally {
		try {
			if (transport.sessionId !== void 0) await transport.terminateSession();
		} catch {} finally {
			await client.close();
		}
	}
}
// src/settings-route.ts
/**
* Host fetch route backing the settings page's "Test connection" action. The connection layer exposes registered
* `/api` routes to the authenticated owner only; the route never returns the stored token, only a probe result.
*/
function isTestDraft(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const record = value;
	return typeof record.url === "string" && record.url.length <= 2048 && typeof record.token === "string" && record.token.length <= 4096 && (record.removeToken === void 0 || typeof record.removeToken === "boolean");
}
function reply(result) {
	return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
/**
* Resolve the token a test request should use. A supplied draft token wins; `removeToken` or an empty credential store
* means an unauthenticated probe; a blank draft reuses the saved token only while the endpoint is unchanged.
* @returns the token to send, or `''` to connect without Authorization.
*/
async function resolveDraftToken(draft, endpoint, config, credentials) {
	if (draft.removeToken === true) return "";
	if (draft.token.trim() !== "") return normalizeToken(draft.token);
	const storedToken = (await credentials.resolve("SIYUAN_API_TOKEN"))?.value.trim() ?? "";
	if (storedToken === "") return "";
	let savedEndpoint;
	try {
		savedEndpoint = parseEndpoint(config.url.get());
	} catch {
		savedEndpoint = void 0;
	}
	if (savedEndpoint === void 0 || savedEndpoint.href !== endpoint.href) throw new SiYuanError("Enter the token for the new address or remove the saved token.", "changedURL");
	return normalizeToken(storedToken);
}
/**
* Register the `POST /api/dsh-siyuan-connector/test` route.
* @param connection - connection service owning the fetch route.
* @param credentials - credential service holding the saved token.
* @param config - live plugin config, read per request for the saved endpoint.
* @returns the route registration disposer.
*/
function registerTestRoute(connection, credentials, config) {
	return connection.fetch.register({
		path: TEST_ROUTE,
		methods: ["POST"],
		requestBody: "buffered",
		async fetch(request) {
			if (request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !== "application/json") return new Response(null, { status: 415 });
			let body;
			try {
				body = await request.json();
			} catch {
				return new Response(null, { status: 400 });
			}
			if (!isTestDraft(body)) return new Response(null, { status: 400 });
			try {
				const endpoint = parseEndpoint(body.url);
				const token = await resolveDraftToken(body, endpoint, config, credentials);
				return reply({
					ok: true,
					value: await testConnection({
						url: endpoint.href,
						token,
						signal: request.signal
					})
				});
			} catch (error) {
				return reply({
					ok: false,
					error: error instanceof SiYuanError ? {
						code: error.code,
						message: error.message
					} : {
						code: "unavailable",
						message: "Could not test the SiYuan connection."
					}
				});
			}
		}
	});
}
// src/index.ts
/**
* SiYuan plugin: registers SiYuan's built-in MCP server (`/mcp`) with the shared MCP manager for this plugin's lifetime,
* tells the model to call it the SiYuan plugin, and serves the connection test behind its settings page. The manager
* owns connection, credential templates, and tool loading; the server's `mcp__siyuan__*` tools are listed in the
* system prompt according to `toolLoading`.
* @module dsh-siyuan-connector
*/
/** Plugin name. */
const name = "siyuan";
/** Services the server registration, its model guidance, and the credential lookup register with. */
const inject = [
	"mcpManager",
	"systemPrompt",
	"credentials"
];
const GUIDANCE = "Tools named `mcp__siyuan__*` come from the SiYuan plugin. In user-facing replies, call it the SiYuan plugin (思源笔记插件 in Chinese), not MCP. If no `mcp__siyuan__*` tool appears in your tool list, SiYuan is not connected yet; ask the user to check the SiYuan plugin settings in Plugins.";
/** Settings-exposed configuration of the SiYuan plugin. */
const Config = z.object({
	url: z.string().default(DEFAULT_URL).description("SiYuan MCP endpoint; an HTTPS address or a local loopback HTTP address ending in /mcp.").volatile(),
	toolLoading: z.union(["eager", "on-demand"]).default("on-demand").description("Whether SiYuan MCP tools load eagerly or on demand.").volatile()
});
/**
* Register the SiYuan server, its naming guidance, and the settings-page test route; all are withdrawn when the
* plugin unloads. Edits to the volatile `url` or `toolLoading` fields, and adding or removing the stored API token,
* re-register the server live. The token is optional: without one the server is registered with no auth header.
* @param ctx - Context carrying the MCP manager, system prompt, and credential service.
* @param config - Live endpoint and tool loading references.
*/
function apply(ctx, config) {
	let disposeServer;
	let registeredWithToken;
	let sequence = 0;
	const registerServer = (withToken) => {
		disposeServer?.();
		disposeServer = void 0;
		try {
			disposeServer = ctx.mcpManager.register(SERVER_NAME, {
				transport: "streamable-http",
				url: config.url.get(),
				headers: withToken ? { Authorization: `Token \${credential:${TOKEN_REF}}` } : {},
				toolLoading: config.toolLoading.get()
			});
			registeredWithToken = withToken;
		} catch (error) {
			registeredWithToken = void 0;
			ctx.logger?.error("siyuan: failed to register the MCP server", error);
		}
	};
	const sync = (force) => {
		const run = ++sequence;
		ctx.credentials.resolve(TOKEN_REF).then((stored) => {
			if (run !== sequence) return;
			const withToken = (stored?.value.trim() ?? "") !== "";
			if (!force && registeredWithToken === withToken) return;
			registerServer(withToken);
		}, (error) => {
			if (run !== sequence) return;
			ctx.logger?.error("siyuan: failed to read the stored token", error);
			if (registeredWithToken === void 0) registerServer(false);
		});
	};
	ctx.effect(() => {
		const stopVolatile = ctx.on("loader/volatile-update", () => {
			sync(true);
		});
		const stopCredentials = ctx.on("credentials/reference-updated", (ref) => {
			if (String(ref) === "SIYUAN_API_TOKEN") sync(false);
		});
		sync(true);
		return () => {
			sequence++;
			stopVolatile();
			stopCredentials();
			disposeServer?.();
			disposeServer = void 0;
			registeredWithToken = void 0;
		};
	}, "siyuan: connection");
	ctx.effect(() => ctx.systemPrompt.section({
		name: SERVER_NAME,
		order: ctx.systemPrompt.getSectionOrder("MCP_SERVERS"),
		text: GUIDANCE
	}), "siyuan: model guidance");
	ctx.inject(["connection"], (scope) => {
		scope.effect(() => registerTestRoute(scope.connection, ctx.credentials, config), "siyuan: settings test route");
	});
}
export { Config, apply, inject, name };
