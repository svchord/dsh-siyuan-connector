window.__ModuleLoader__.load({
  id: "dsh-siyuan-connector",
  factory(require) {
    const module = { exports: {} };
    const exports = module.exports;
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
let react = require("react");
let _deepseek_ai_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
let react_jsx_runtime = require("react/jsx-runtime");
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
/** Longest accepted API token, enforced by both the Host route and the settings form. */
const MAX_TOKEN_LENGTH = 4096;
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
/** Error codes the settings page knows how to explain. */
const SIYUAN_ERROR_CODES = [
	"invalidURL",
	"invalidToken",
	"changedURL",
	"denied",
	"timeout",
	"unreachable",
	"noExposedTools",
	"unavailable"
];
/**
* Runtime guard for error codes crossing the Host/client boundary.
* @param value - untrusted reply field.
* @returns whether the value is one of the known error codes.
*/
function isSiYuanErrorCode(value) {
	return typeof value === "string" && SIYUAN_ERROR_CODES.includes(value);
}
// src/client/controller.ts
/**
* Settings page controller: owns the staged draft, saves it to the volatile config namespace plus the credential
* store, and drives the Host connection test. React reads snapshots through `useSyncExternalStore`.
*/
/** Settings namespace exposed by the Host plugin (the profile entry id). */
const SETTINGS_NAMESPACE = SERVER_NAME;
/**
* Validate a draft endpoint the same way the Host does before sending it.
* @param value - candidate URL text.
* @returns the normalized href, or undefined when refused.
*/
function normalizeUrl(value) {
	return parseEndpointUrl(value)?.href;
}
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function credentialAccepted(result) {
	if (result === false) return false;
	return !(isRecord(result) && result.ok === false);
}
function decodeSettings(snapshot) {
	const value = isRecord(snapshot.value) ? snapshot.value : {};
	return {
		url: typeof value.url === "string" && value.url.trim() !== "" ? value.url : DEFAULT_URL,
		toolLoading: value.toolLoading === "eager" ? "eager" : "on-demand"
	};
}
/**
* Whether the settings form holds changes not yet committed to the Host.
* @param state - current controller snapshot.
* @returns true when a save would write something.
*/
function isDirty(state) {
	if ((normalizeUrl(state.draftUrl) ?? state.draftUrl.trim()) !== (normalizeUrl(state.saved.url) ?? state.saved.url) || state.draftToolLoading !== state.saved.toolLoading) return true;
	if (state.removeToken) return state.tokenConfigured;
	return state.tokenInput.trim() !== "";
}
/**
* Ask the Host plugin to probe SiYuan with this draft.
* @param draft - endpoint, optional replacement token (blank keeps the saved token), and pending removal flag.
* @param signal - abort signal owned by the controller.
* @returns the Host reply.
*/
async function callTestRoute(draft, signal) {
	let response;
	try {
		response = await fetch(`.${TEST_ROUTE}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(draft),
			signal
		});
	} catch (error) {
		if (signal.aborted) throw error;
		return {
			ok: false,
			error: {
				code: "unreachable",
				message: "Could not reach the Host plugin route."
			}
		};
	}
	if (!response.ok) return {
		ok: false,
		error: {
			code: "unavailable",
			message: `Host route answered ${String(response.status)}.`
		}
	};
	const body = await response.json().catch(() => void 0);
	if (!isRecord(body) || typeof body.ok !== "boolean") return {
		ok: false,
		error: {
			code: "unavailable",
			message: "Invalid reply from the Host plugin route."
		}
	};
	if (body.ok) {
		const value = isRecord(body.value) ? body.value : {};
		const toolCount = typeof value.toolCount === "number" ? value.toolCount : 0;
		const version = typeof value.version === "string" ? value.version : void 0;
		return {
			ok: true,
			value: version === void 0 ? { toolCount } : {
				version,
				toolCount
			}
		};
	}
	const error = isRecord(body.error) ? body.error : {};
	return {
		ok: false,
		error: {
			code: isSiYuanErrorCode(error.code) ? error.code : "unavailable",
			message: typeof error.message === "string" ? error.message : "Connection test failed."
		}
	};
}
/** Reactive settings controller for the SiYuan connection card. */
var SettingsController = class {
	scope;
	remote;
	listeners = /* @__PURE__ */ new Set();
	disposers = [];
	scopeForm;
	state = {
		phase: "loading",
		writable: false,
		saved: {
			url: DEFAULT_URL,
			toolLoading: "on-demand"
		},
		draftUrl: DEFAULT_URL,
		draftToolLoading: "on-demand",
		tokenInput: "",
		removeToken: false,
		tokenConfigured: false,
		tokenWritable: false,
		busy: null,
		feedback: null
	};
	disposed = false;
	credentialRead = 0;
	abort = null;
	/**
	* @param ctx - browser plugin context carrying the settings and credential services.
	*/
	constructor(ctx) {
		this.scope = ctx.configForms;
		this.remote = ctx.remote;
		this.scopeForm = this.scope.get(SETTINGS_NAMESPACE);
		this.disposers.push(this.scopeForm.subscribe(() => {
			this.syncFromScope();
		}));
		this.disposers.push(this.remote.$on("credentials/reference-updated", (ref) => {
			if (String(ref) === "SIYUAN_API_TOKEN") this.refreshCredential();
		}));
		this.syncFromScope();
		this.refreshCredential();
	}
	/** @returns the current immutable snapshot. */
	getSnapshot = () => this.state;
	/**
	* Observe snapshot replacements.
	* @param listener - invoked after each snapshot change.
	* @returns the disposer removing the listener.
	*/
	subscribe = (listener) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};
	/** Re-read settings and credentials after a failed read. */
	retry = () => {
		this.syncFromScope();
		this.refreshCredential();
	};
	/** Stage a new MCP URL. */
	setUrl = (draftUrl) => {
		this.setState({
			draftUrl,
			feedback: null
		});
	};
	/** Stage a new tool loading mode. */
	setToolLoading = (draftToolLoading) => {
		this.setState({
			draftToolLoading,
			feedback: null
		});
	};
	/** Stage a replacement API token; typing clears a pending removal. */
	setToken = (tokenInput) => {
		this.setState({
			tokenInput,
			removeToken: false,
			feedback: null
		});
	};
	/** Stage or cancel removal of the saved token; removal wins over any typed token. */
	setRemoveToken = (removeToken) => {
		this.setState({
			removeToken,
			tokenInput: removeToken ? "" : this.state.tokenInput,
			feedback: null
		});
	};
	/** Drop staged edits and return to the committed values. */
	discard = () => {
		this.setState({
			draftUrl: this.state.saved.url,
			draftToolLoading: this.state.saved.toolLoading,
			tokenInput: "",
			removeToken: false,
			feedback: null
		});
	};
	/** Probe the staged connection through the Host test route. */
	test = async () => {
		if (this.state.busy !== null || this.disposed) return;
		const validated = this.validateDrafts();
		if ("error" in validated) {
			this.setState({ feedback: validated.error });
			return;
		}
		this.setState({
			busy: "testing",
			feedback: null
		});
		const controller = new AbortController();
		this.abort = controller;
		try {
			const reply = await callTestRoute({
				url: validated.url,
				token: validated.token,
				removeToken: this.state.removeToken
			}, controller.signal);
			if (this.disposed || controller.signal.aborted) return;
			if (reply.ok) this.setState({ feedback: {
				tone: "success",
				key: "connected",
				params: { count: reply.value.toolCount }
			} });
			else this.setState({ feedback: {
				tone: "error",
				key: reply.error.code
			} });
		} catch {
			if (!controller.signal.aborted && !this.disposed) this.setState({ feedback: {
				tone: "error",
				key: "unreachable"
			} });
		} finally {
			if (this.abort === controller) this.abort = null;
			if (!this.disposed) this.setState({ busy: null });
		}
	};
	/** Persist staged settings to the volatile config namespace and the credential store. */
	save = async () => {
		if (this.state.busy !== null || this.disposed) return;
		if (!this.state.writable) {
			this.setState({ feedback: {
				tone: "error",
				key: "readOnly"
			} });
			return;
		}
		const validated = this.validateDrafts();
		if ("error" in validated) {
			this.setState({ feedback: validated.error });
			return;
		}
		const { url, token } = validated;
		const toolLoading = this.state.draftToolLoading;
		const previous = { ...this.state.saved };
		const ops = [];
		const rollbackOps = [];
		if (url !== (normalizeUrl(previous.url) ?? previous.url)) {
			ops.push({
				op: "set",
				path: ["url"],
				value: url
			});
			rollbackOps.push({
				op: "set",
				path: ["url"],
				value: previous.url
			});
		}
		if (toolLoading !== previous.toolLoading) {
			ops.push({
				op: "set",
				path: ["toolLoading"],
				value: toolLoading
			});
			rollbackOps.push({
				op: "set",
				path: ["toolLoading"],
				value: previous.toolLoading
			});
		}
		const removeToken = this.state.removeToken;
		this.setState({
			busy: "saving",
			feedback: null
		});
		let configApplied = false;
		try {
			if (ops.length > 0) {
				if (!await this.scopeForm.mutate(ops)) {
					if (!this.disposed) this.setState({ feedback: {
						tone: "error",
						key: "saveFailed"
					} });
					return;
				}
				configApplied = true;
			}
			if (!await this.writeToken(token, removeToken)) {
				if (configApplied) await this.rollbackConfig(rollbackOps);
				if (!this.disposed) {
					this.syncFromScope();
					this.setState({ feedback: {
						tone: "error",
						key: "saveFailed"
					} });
					await this.refreshCredential();
				}
				return;
			}
			if (!this.disposed) {
				const saved = {
					url,
					toolLoading
				};
				this.setState({
					saved,
					draftUrl: url,
					draftToolLoading: toolLoading,
					tokenInput: "",
					removeToken: false,
					feedback: {
						tone: "success",
						key: "saved"
					}
				});
				await this.refreshCredential();
			}
		} catch {
			if (configApplied) await this.rollbackConfig(rollbackOps);
			if (!this.disposed) {
				this.syncFromScope();
				this.setState({ feedback: {
					tone: "error",
					key: "saveFailed"
				} });
				await this.refreshCredential();
			}
		} finally {
			if (!this.disposed) this.setState({ busy: null });
		}
	};
	async writeToken(token, remove) {
		if (remove) return credentialAccepted(await this.remote.credentials.unset(TOKEN_REF));
		if (token === "") return true;
		if (!credentialAccepted(await this.remote.credentials.set("SIYUAN_API_TOKEN", token))) return false;
		const view = await this.fetchCredential();
		if (view === void 0 || view.configured) return true;
		if (!this.state.tokenConfigured) try {
			await this.remote.credentials.unset(TOKEN_REF);
		} catch {}
		return false;
	}
	async rollbackConfig(ops) {
		if (ops.length === 0) return true;
		try {
			return await this.scopeForm.mutate(ops);
		} catch {
			return false;
		}
	}
	/** Release subscriptions and abort an in-flight test. */
	dispose() {
		this.disposed = true;
		this.abort?.abort();
		for (const dispose of this.disposers.splice(0)) dispose();
		this.listeners.clear();
	}
	setState(patch) {
		this.state = {
			...this.state,
			...patch
		};
		for (const listener of [...this.listeners]) listener();
	}
	syncFromScope() {
		if (this.disposed) return;
		const snapshot = this.scopeForm.getSnapshot();
		if (snapshot.status !== "ready") {
			this.setState({
				phase: snapshot.status,
				writable: snapshot.writable
			});
			return;
		}
		const saved = decodeSettings(snapshot);
		const previousSavedUrl = normalizeUrl(this.state.saved.url) ?? this.state.saved.url;
		const clean = (normalizeUrl(this.state.draftUrl) ?? this.state.draftUrl.trim()) === previousSavedUrl && this.state.draftToolLoading === this.state.saved.toolLoading;
		this.setState({
			phase: "ready",
			writable: snapshot.writable,
			saved,
			...clean ? {
				draftUrl: saved.url,
				draftToolLoading: saved.toolLoading
			} : {}
		});
	}
	async fetchCredential() {
		try {
			const response = await this.remote.credentials.describe([TOKEN_REF]);
			if (!response.ok) return void 0;
			const view = response.value?.[TOKEN_REF];
			return {
				configured: view?.configured === true,
				writable: view?.writable !== false
			};
		} catch {
			return;
		}
	}
	async refreshCredential() {
		const sequence = ++this.credentialRead;
		const view = await this.fetchCredential();
		if (this.disposed || sequence !== this.credentialRead || view === void 0) return;
		const patch = {
			tokenConfigured: view.configured,
			tokenWritable: view.writable
		};
		if (!view.configured && this.state.removeToken) patch.removeToken = false;
		this.setState(patch);
	}
	validateDrafts() {
		const url = normalizeUrl(this.state.draftUrl);
		if (url === void 0) return { error: {
			tone: "error",
			key: "invalidURL"
		} };
		const tokenInput = this.state.tokenInput.trim();
		if (tokenInput !== "") {
			const token = normalizeTokenValue(tokenInput);
			if (token === void 0) return { error: {
				tone: "error",
				key: "invalidToken"
			} };
			return {
				url,
				token
			};
		}
		if (this.state.removeToken) return {
			url,
			token: ""
		};
		if (this.state.tokenConfigured) {
			if ((normalizeUrl(this.state.saved.url) ?? this.state.saved.url) !== url) return { error: {
				tone: "error",
				key: "changedURL"
			} };
		}
		return {
			url,
			token: ""
		};
	}
};
// src/client/SettingsCard.tsx
/**
* SiYuan connection settings card: rendered on the plugin bundle page (`plugins.bundle.config`). MCP URL and tool
* loading edits persist to the volatile config namespace; the API token is write-only and stored in DSH's credential
* store. "Test connection" probes SiYuan through the Host plugin's fetch route.
*/
/**
* Render the SiYuan connection settings card.
* @param props - locale reader and injected controller.
* @returns the settings card, or its loading/unavailable state.
*/
function SettingsCard({ t, controller }) {
	const state = (0, react.useSyncExternalStore)(controller.subscribe, controller.getSnapshot);
	const titleId = (0, react.useId)();
	const urlId = (0, react.useId)();
	const urlHintId = (0, react.useId)();
	const tokenId = (0, react.useId)();
	const tokenHintId = (0, react.useId)();
	const loadingId = (0, react.useId)();
	const loadingHintId = (0, react.useId)();
	if (state.phase === "loading") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
		className: "syd-root",
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			className: "syd-state-card",
			role: "status",
			"aria-live": "polite",
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconLoadingOutlineRegular, {
				size: 18,
				className: "syd-spin"
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "syd-state-body",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: "syd-state-title",
					children: t("loading")
				})
			})]
		})
	});
	if (state.phase === "unavailable") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
		className: "syd-root",
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			className: "syd-state-card",
			role: "alert",
			children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "syd-mark",
					"aria-hidden": "true",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconWarningTriangleOutlineRegular, { size: 18 })
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "syd-state-body",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: "syd-state-title",
						children: t("unavailable")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: "syd-hint",
						children: t("unavailableHint")
					})]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
					variant: "outline",
					size: "sm",
					icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconRefreshOutlineRegular, { size: 13 }),
					onClick: controller.retry,
					children: t("retry")
				})
			]
		})
	});
	const dirty = isDirty(state);
	const busy = state.busy !== null;
	const editable = state.writable && !busy;
	const feedback = state.feedback;
	const urlInvalid = feedback?.tone === "error" && feedback.key === "invalidURL";
	const tokenInvalid = feedback?.tone === "error" && (feedback.key === "invalidToken" || feedback.key === "changedURL");
	const readOnly = !state.writable || !state.tokenWritable;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
		className: "syd-root",
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
			className: "syd-card",
			"aria-labelledby": titleId,
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
				className: "syd-header",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "syd-mark",
						"aria-hidden": "true",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconCordisPluginOutlineRegular, { size: 19 })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "syd-heading",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "syd-title-row",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
								id: titleId,
								className: "syd-title",
								children: t("title")
							})
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: "syd-subtitle",
							children: t("subtitle")
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "syd-status",
						children: state.tokenConfigured ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Tag, {
							tone: "success",
							children: t("tokenConfigured")
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Tag, {
							tone: "neutral",
							children: t("tokenNotSet")
						})
					})
				]
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
				className: "syd-form",
				onSubmit: (event) => {
					event.preventDefault();
					if (dirty && editable) controller.save();
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "syd-field",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "syd-label-row",
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
									className: "syd-label",
									htmlFor: urlId,
									children: t("url")
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Input, {
								id: urlId,
								className: `syd-input syd-mono${urlInvalid ? " syd-invalid" : ""}`,
								type: "url",
								inputMode: "url",
								spellCheck: false,
								autoComplete: "off",
								placeholder: DEFAULT_URL,
								value: state.draftUrl,
								disabled: !editable,
								"aria-invalid": urlInvalid ? true : void 0,
								"aria-describedby": urlHintId,
								icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "syd-input-icon",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconLinkOutlineRegular, { size: 15 })
								}),
								onChange: (event) => {
									controller.setUrl(event.target.value);
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "syd-hint",
								id: urlHintId,
								children: t("urlHint")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "syd-field",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "syd-label-row",
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
									className: "syd-label",
									htmlFor: tokenId,
									children: t("token")
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Input, {
								id: tokenId,
								className: `syd-input syd-mono${tokenInvalid ? " syd-invalid" : ""}`,
								type: "password",
								autoComplete: "new-password",
								spellCheck: false,
								maxLength: MAX_TOKEN_LENGTH,
								placeholder: state.tokenConfigured ? t("savedToken") : t("tokenPlaceholder"),
								value: state.tokenInput,
								disabled: !editable || state.removeToken,
								"aria-invalid": tokenInvalid ? true : void 0,
								"aria-describedby": tokenHintId,
								icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "syd-input-icon",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconApiOutlineRegular, { size: 15 })
								}),
								onChange: (event) => {
									controller.setToken(event.target.value);
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "syd-hint",
								id: tokenHintId,
								children: t("tokenHint")
							}),
							state.tokenConfigured ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Checkbox, {
								className: "syd-checkbox",
								checked: state.removeToken,
								disabled: !editable,
								label: t("remove"),
								onChange: (next) => {
									controller.setRemoveToken(next);
								}
							}) : null
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "syd-field",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "syd-label",
								children: t("toolLoading")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "syd-segment-row",
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.SegmentedControl, {
									id: loadingId,
									value: state.draftToolLoading,
									label: t("toolLoading"),
									disabled: !editable,
									options: [{
										value: "on-demand",
										label: t("onDemand")
									}, {
										value: "eager",
										label: t("eager")
									}],
									onChange: (next) => {
										controller.setToolLoading(next);
									}
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "syd-hint syd-segment-hint",
								id: loadingHintId,
								children: state.draftToolLoading === "eager" ? t("eagerHint") : t("onDemandHint")
							})
						]
					}),
					feedback !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "syd-feedback",
						"data-tone": feedback.tone,
						role: feedback.tone === "error" ? "alert" : "status",
						"aria-live": feedback.tone === "error" ? "assertive" : "polite",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "syd-feedback-icon",
							"aria-hidden": "true",
							children: feedback.tone === "success" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconCheckCircleFillRegular, { size: 16 }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconWarningTriangleOutlineRegular, { size: 16 })
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t(feedback.key, feedback.params) })]
					}) : null,
					readOnly ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: "syd-note",
						role: "note",
						children: t("readOnly")
					}) : null,
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "syd-actions",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
								className: "syd-action-button",
								variant: "outline",
								size: "md",
								disabled: !state.writable || busy,
								onClick: () => {
									controller.test();
								},
								children: state.busy === "testing" ? t("testing") : t("test")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
								className: "syd-action-button",
								variant: "ghost",
								size: "md",
								disabled: !editable || !dirty,
								onClick: controller.discard,
								children: t("discard")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "syd-spacer" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
								className: "syd-action-button syd-save-button",
								variant: "primary",
								size: "md",
								type: "submit",
								disabled: !editable || !dirty,
								children: state.busy === "saving" ? t("saving") : t("save")
							})
						]
					})
				]
			})]
		})
	});
}
// src/client/locales.ts
/**
* Settings page copy for the SiYuan connection card. `zh` and `en` define the key set; the remaining languages
* mirror it. Placeholders use DSH's `{name}` interpolation syntax.
*/
/** Locale namespace of the SiYuan connection settings copy. */
const NS = "siyuanConnection";
/** Dictionaries for every shipped interface language. */
const DICTIONARIES = {
	zh: {
		title: "思源连接",
		subtitle: "连接本机或可访问的思源工作空间，在对话中直接搜索、读取和编辑笔记。",
		url: "MCP 地址",
		urlHint: "支持 HTTPS，或本机回环地址上的 HTTP，路径需以 /mcp 结尾。",
		token: "思源 API Token",
		tokenHint: "可选。在思源的「设置 - 鉴权」中查看 API Token；思源未设置 Token 时留空即可",
		savedToken: "已配置 Token，留空可保留",
		tokenPlaceholder: "输入思源 API Token（可留空）",
		tokenConfigured: "Token 已配置",
		tokenNotSet: "未设置 Token（可留空）",
		remove: "保存时移除 Token",
		toolLoading: "工具加载方式",
		onDemand: "按需加载",
		onDemandHint: "默认。模型只在需要时加载思源工具，节省上下文。",
		eager: "全部加载",
		eagerHint: "立即把所有思源工具加入提示词；工具较多时会占用更多上下文。",
		test: "测试连接",
		save: "保存",
		discard: "还原",
		retry: "重试",
		loading: "正在读取连接设置...",
		testing: "正在测试连接...",
		saving: "正在保存...",
		saved: "已保存连接设置",
		connected: "连接成功，思源已开放 {count} 个 MCP 工具",
		unavailable: "无法打开思源连接设置",
		unavailableHint: "请确认思源插件已启用，然后重试。",
		invalidURL: "请输入以 /mcp 结尾的 HTTPS 或本机 HTTP 地址，省略查询参数和片段",
		invalidToken: "请输入有效的思源 API Token",
		changedURL: "请输入新地址的 Token，或移除已保存的 Token",
		denied: "思源拒绝访问，请检查 Token 和工作空间访问权限",
		timeout: "连接思源超时",
		unreachable: "无法连接思源，请确认思源正在运行并检查 MCP 地址",
		noExposedTools: "已连接思源，但还没有开放 MCP 工具，请在思源的 MCP 对外提供设置中至少开放一个工具",
		saveFailed: "保存失败，请重试",
		readOnly: "当前配置为只读，无法在此修改"
	},
	en: {
		title: "SiYuan connection",
		subtitle: "Connect a local or reachable SiYuan workspace to search, read, and edit notes in conversations.",
		url: "MCP URL",
		urlHint: "Use HTTPS, or plain HTTP on a loopback address, with a path ending in /mcp.",
		token: "SiYuan API token",
		tokenHint: "Optional. Find the API token in SiYuan under Settings - Authentication; leave blank if SiYuan has none set.",
		savedToken: "Token configured. Leave blank to keep it.",
		tokenPlaceholder: "Enter the SiYuan API token (optional)",
		tokenConfigured: "Token configured",
		tokenNotSet: "No token (optional)",
		remove: "Remove token on save",
		toolLoading: "Tool loading",
		onDemand: "On demand",
		onDemandHint: "Default. The model loads SiYuan tools only when it needs them, saving context.",
		eager: "All at once",
		eagerHint: "Lists every SiYuan tool in the prompt immediately; large catalogs take more context.",
		test: "Test connection",
		save: "Save",
		discard: "Reset",
		retry: "Retry",
		loading: "Loading connection settings...",
		testing: "Testing connection...",
		saving: "Saving...",
		saved: "Connection settings saved.",
		connected: "Connected. SiYuan exposes {count} MCP tools.",
		unavailable: "Could not open the SiYuan connection settings.",
		unavailableHint: "Make sure the SiYuan plugin is enabled, then try again.",
		invalidURL: "Use an HTTPS or local HTTP address ending in /mcp, without a query or fragment.",
		invalidToken: "Enter a valid SiYuan API token.",
		changedURL: "Enter the token for the new address or remove the saved token.",
		denied: "SiYuan denied access. Check the token and workspace access.",
		timeout: "The SiYuan connection timed out.",
		unreachable: "Could not reach SiYuan. Check that it is running and verify the MCP URL.",
		noExposedTools: "Connected, but SiYuan exposes no MCP tools yet. Expose at least one tool in SiYuan’s MCP settings.",
		saveFailed: "Could not save the connection settings. Try again.",
		readOnly: "These settings are read-only right now and cannot be changed here."
	},
	ja: {
		title: "SiYuan 接続",
		subtitle: "ローカルまたは接続可能な SiYuan ワークスペースに接続し、会話からノートを検索・閲覧・編集します。",
		url: "MCP URL",
		urlHint: "HTTPS、またはループバックアドレスの HTTP で、パスを /mcp で終えてください。",
		token: "SiYuan API トークン",
		tokenHint: "任意。API トークンは SiYuan の「設定 - 認証」で確認できます。SiYuan 側で未設定なら空欄のままで構いません。",
		savedToken: "トークンは設定済みです。空欄のままにすると保持されます。",
		tokenPlaceholder: "SiYuan API トークンを入力（任意）",
		tokenConfigured: "トークン設定済み",
		tokenNotSet: "トークン未設定（任意）",
		remove: "保存時にトークンを削除",
		toolLoading: "ツールの読み込み",
		onDemand: "必要時のみ",
		onDemandHint: "既定。モデルが必要なときだけ SiYuan ツールを読み込み、コンテキストを節約します。",
		eager: "すべて即時",
		eagerHint: "すべての SiYuan ツールをすぐにプロンプトへ追加します。ツールが多いとコンテキストを多く使います。",
		test: "接続をテスト",
		save: "保存",
		discard: "元に戻す",
		retry: "再試行",
		loading: "接続設定を読み込み中...",
		testing: "接続をテスト中...",
		saving: "保存中...",
		saved: "接続設定を保存しました",
		connected: "接続しました。SiYuan は {count} 個の MCP ツールを公開しています。",
		unavailable: "SiYuan 接続設定を開けませんでした。",
		unavailableHint: "SiYuan プラグインが有効になっているか確認して、再試行してください。",
		invalidURL: "/mcp で終わる HTTPS またはローカル HTTP のアドレスを、クエリやフラグメントなしで入力してください。",
		invalidToken: "有効な SiYuan API トークンを入力してください。",
		changedURL: "新しいアドレスのトークンを入力するか、保存済みのトークンを削除してください。",
		denied: "SiYuan にアクセスを拒否されました。トークンとワークスペースの権限を確認してください。",
		timeout: "SiYuan への接続がタイムアウトしました。",
		unreachable: "SiYuan に接続できません。起動していることと MCP URL を確認してください。",
		noExposedTools: "接続しましたが、SiYuan はまだ MCP ツールを公開していません。SiYuan の MCP 設定で少なくとも 1 つのツールを公開してください。",
		saveFailed: "接続設定を保存できませんでした。もう一度お試しください。",
		readOnly: "現在この設定は読み取り専用のため、ここでは変更できません。"
	},
	es: {
		title: "Conexión de SiYuan",
		subtitle: "Conecte un espacio de trabajo de SiYuan local o accesible para buscar, leer y editar notas en las conversaciones.",
		url: "URL de MCP",
		urlHint: "Use HTTPS, o HTTP sin cifrar en una dirección de bucle local, con una ruta que termine en /mcp.",
		token: "Token de API de SiYuan",
		tokenHint: "Opcional. Encuentre el token de API en SiYuan, en Ajustes - Autenticación; déjelo en blanco si SiYuan no tiene ninguno configurado.",
		savedToken: "Token configurado. Déjelo en blanco para conservarlo.",
		tokenPlaceholder: "Introduzca el token de API de SiYuan (opcional)",
		tokenConfigured: "Token configurado",
		tokenNotSet: "Sin token (opcional)",
		remove: "Eliminar el token al guardar",
		toolLoading: "Carga de herramientas",
		onDemand: "A demanda",
		onDemandHint: "Predeterminado. El modelo carga las herramientas de SiYuan solo cuando las necesita y ahorra contexto.",
		eager: "Todas a la vez",
		eagerHint: "Incluye inmediatamente todas las herramientas de SiYuan en el prompt; los catálogos grandes usan más contexto.",
		test: "Probar conexión",
		save: "Guardar",
		discard: "Restablecer",
		retry: "Reintentar",
		loading: "Cargando ajustes de conexión...",
		testing: "Probando conexión...",
		saving: "Guardando...",
		saved: "Ajustes de conexión guardados.",
		connected: "Conectado. SiYuan expone {count} herramientas MCP.",
		unavailable: "No se pudieron abrir los ajustes de conexión de SiYuan.",
		unavailableHint: "Compruebe que el complemento SiYuan está activado y vuelva a intentarlo.",
		invalidURL: "Use una dirección HTTPS o HTTP local que termine en /mcp, sin consulta ni fragmento.",
		invalidToken: "Introduzca un token de API de SiYuan válido.",
		changedURL: "Introduzca el token de la nueva dirección o elimine el token guardado.",
		denied: "SiYuan denegó el acceso. Compruebe el token y el acceso al espacio de trabajo.",
		timeout: "Se agotó el tiempo de conexión con SiYuan.",
		unreachable: "No se pudo contactar con SiYuan. Compruebe que está en ejecución y verifique la URL de MCP.",
		noExposedTools: "Conectado, pero SiYuan aún no expone herramientas MCP. Exponga al menos una herramienta en los ajustes MCP de SiYuan.",
		saveFailed: "No se pudieron guardar los ajustes de conexión. Inténtelo de nuevo.",
		readOnly: "Estos ajustes son de solo lectura en este momento y no se pueden cambiar aquí."
	},
	fr: {
		title: "Connexion SiYuan",
		subtitle: "Connectez un espace de travail SiYuan local ou accessible pour rechercher, lire et modifier vos notes dans les conversations.",
		url: "URL MCP",
		urlHint: "Utilisez HTTPS, ou HTTP en clair sur une adresse de bouclage, avec un chemin se terminant par /mcp.",
		token: "Jeton d’API SiYuan",
		tokenHint: "Facultatif. Le jeton d’API se trouve dans SiYuan, sous Paramètres - Authentification ; laissez vide si aucun jeton n’y est défini.",
		savedToken: "Jeton configuré. Laissez vide pour le conserver.",
		tokenPlaceholder: "Saisissez le jeton d’API SiYuan (facultatif)",
		tokenConfigured: "Jeton configuré",
		tokenNotSet: "Aucun jeton (facultatif)",
		remove: "Supprimer le jeton à l’enregistrement",
		toolLoading: "Chargement des outils",
		onDemand: "À la demande",
		onDemandHint: "Par défaut. Le modèle charge les outils SiYuan seulement quand il en a besoin, ce qui économise du contexte.",
		eager: "Tout charger",
		eagerHint: "Ajoute immédiatement tous les outils SiYuan à l’invite ; un catalogue volumineux consomme plus de contexte.",
		test: "Tester la connexion",
		save: "Enregistrer",
		discard: "Réinitialiser",
		retry: "Réessayer",
		loading: "Chargement des paramètres de connexion...",
		testing: "Test de la connexion...",
		saving: "Enregistrement...",
		saved: "Paramètres de connexion enregistrés.",
		connected: "Connecté. SiYuan expose {count} outils MCP.",
		unavailable: "Impossible d’ouvrir les paramètres de connexion SiYuan.",
		unavailableHint: "Vérifiez que le plugin SiYuan est activé, puis réessayez.",
		invalidURL: "Utilisez une adresse HTTPS ou HTTP locale se terminant par /mcp, sans requête ni fragment.",
		invalidToken: "Saisissez un jeton d’API SiYuan valide.",
		changedURL: "Saisissez le jeton de la nouvelle adresse ou supprimez le jeton enregistré.",
		denied: "SiYuan a refusé l’accès. Vérifiez le jeton et l’accès à l’espace de travail.",
		timeout: "La connexion à SiYuan a expiré.",
		unreachable: "Impossible de joindre SiYuan. Vérifiez qu’il est démarré et contrôlez l’URL MCP.",
		noExposedTools: "Connecté, mais SiYuan n’expose encore aucun outil MCP. Exposez au moins un outil dans les paramètres MCP de SiYuan.",
		saveFailed: "Impossible d’enregistrer les paramètres de connexion. Réessayez.",
		readOnly: "Ces paramètres sont en lecture seule pour le moment et ne peuvent pas être modifiés ici."
	},
	de: {
		title: "SiYuan-Verbindung",
		subtitle: "Verbinden Sie einen lokalen oder erreichbaren SiYuan-Arbeitsbereich, um Notizen in Unterhaltungen zu durchsuchen, zu lesen und zu bearbeiten.",
		url: "MCP-URL",
		urlHint: "Verwenden Sie HTTPS oder lokales HTTP auf einer Loopback-Adresse mit einem Pfad, der auf /mcp endet.",
		token: "SiYuan-API-Token",
		tokenHint: "Optional. Das API-Token finden Sie in SiYuan unter Einstellungen - Authentifizierung; leer lassen, wenn in SiYuan keines gesetzt ist.",
		savedToken: "Token ist gespeichert. Leer lassen, um es zu behalten.",
		tokenPlaceholder: "SiYuan-API-Token eingeben (optional)",
		tokenConfigured: "Token gespeichert",
		tokenNotSet: "Kein Token (optional)",
		remove: "Token beim Speichern entfernen",
		toolLoading: "Werkzeug-Laden",
		onDemand: "Bei Bedarf",
		onDemandHint: "Standard. Das Modell lädt SiYuan-Werkzeuge nur bei Bedarf und spart so Kontext.",
		eager: "Alle auf einmal",
		eagerHint: "Fügt sofort alle SiYuan-Werkzeuge in den Prompt ein; große Kataloge verbrauchen mehr Kontext.",
		test: "Verbindung testen",
		save: "Speichern",
		discard: "Zurücksetzen",
		retry: "Erneut versuchen",
		loading: "Verbindungseinstellungen werden geladen...",
		testing: "Verbindung wird getestet...",
		saving: "Wird gespeichert...",
		saved: "Verbindungseinstellungen gespeichert.",
		connected: "Verbunden. SiYuan stellt {count} MCP-Werkzeuge bereit.",
		unavailable: "Die SiYuan-Verbindungseinstellungen konnten nicht geöffnet werden.",
		unavailableHint: "Stellen Sie sicher, dass das SiYuan-Plugin aktiviert ist, und versuchen Sie es erneut.",
		invalidURL: "Verwenden Sie eine HTTPS- oder lokale HTTP-Adresse, die auf /mcp endet, ohne Abfrage oder Fragment.",
		invalidToken: "Geben Sie ein gültiges SiYuan-API-Token ein.",
		changedURL: "Geben Sie das Token für die neue Adresse ein oder entfernen Sie das gespeicherte Token.",
		denied: "SiYuan hat den Zugriff verweigert. Prüfen Sie Token und Arbeitsbereichszugriff.",
		timeout: "Die Verbindung zu SiYuan hat das Zeitlimit überschritten.",
		unreachable: "SiYuan ist nicht erreichbar. Prüfen Sie, ob es läuft, und kontrollieren Sie die MCP-URL.",
		noExposedTools: "Verbunden, aber SiYuan stellt noch keine MCP-Werkzeuge bereit. Stellen Sie mindestens ein Werkzeug in den MCP-Einstellungen von SiYuan bereit.",
		saveFailed: "Die Verbindungseinstellungen konnten nicht gespeichert werden. Versuchen Sie es erneut.",
		readOnly: "Diese Einstellungen sind derzeit schreibgeschützt und können hier nicht geändert werden."
	},
	ru: {
		title: "Подключение SiYuan",
		subtitle: "Подключите локальное или доступное рабочее пространство SiYuan, чтобы искать, читать и редактировать заметки в диалогах.",
		url: "URL MCP",
		urlHint: "Используйте HTTPS или локальный HTTP на loopback-адресе с путём, оканчивающимся на /mcp.",
		token: "API-токен SiYuan",
		tokenHint: "Необязательно. API-токен можно найти в SiYuan в разделе «Настройки - Аутентификация»; оставьте поле пустым, если токен в SiYuan не задан.",
		savedToken: "Токен сохранён. Оставьте поле пустым, чтобы сохранить его.",
		tokenPlaceholder: "Введите API-токен SiYuan (необязательно)",
		tokenConfigured: "Токен сохранён",
		tokenNotSet: "Токен не задан (необязательно)",
		remove: "Удалить токен при сохранении",
		toolLoading: "Загрузка инструментов",
		onDemand: "По требованию",
		onDemandHint: "По умолчанию. Модель загружает инструменты SiYuan только при необходимости, экономя контекст.",
		eager: "Все сразу",
		eagerHint: "Сразу добавляет все инструменты SiYuan в запрос; большой каталог занимает больше контекста.",
		test: "Проверить подключение",
		save: "Сохранить",
		discard: "Сбросить",
		retry: "Повторить",
		loading: "Загрузка параметров подключения...",
		testing: "Проверка подключения...",
		saving: "Сохранение...",
		saved: "Параметры подключения сохранены.",
		connected: "Подключено. SiYuan предоставляет инструментов MCP: {count}.",
		unavailable: "Не удалось открыть параметры подключения SiYuan.",
		unavailableHint: "Убедитесь, что плагин SiYuan включён, и повторите попытку.",
		invalidURL: "Укажите HTTPS- или локальный HTTP-адрес с путём /mcp в конце, без параметров запроса и фрагмента.",
		invalidToken: "Введите действительный API-токен SiYuan.",
		changedURL: "Введите токен для нового адреса или удалите сохранённый токен.",
		denied: "SiYuan отказал в доступе. Проверьте токен и доступ к рабочему пространству.",
		timeout: "Время ожидания подключения к SiYuan истекло.",
		unreachable: "Не удалось связаться с SiYuan. Проверьте, что он запущен, и убедитесь в правильности URL MCP.",
		noExposedTools: "Подключение установлено, но SiYuan пока не предоставляет инструменты MCP. Откройте хотя бы один инструмент в настройках MCP SiYuan.",
		saveFailed: "Не удалось сохранить параметры подключения. Повторите попытку.",
		readOnly: "Сейчас эти параметры доступны только для чтения и не могут быть изменены здесь."
	},
	pt: {
		title: "Conexão do SiYuan",
		subtitle: "Conecte um workspace do SiYuan local ou acessível para pesquisar, ler e editar notas nas conversas.",
		url: "URL do MCP",
		urlHint: "Use HTTPS, ou HTTP local em um endereço de loopback, com um caminho terminado em /mcp.",
		token: "Token de API do SiYuan",
		tokenHint: "Opcional. Encontre o token de API no SiYuan em Configurações - Autenticação; deixe em branco se o SiYuan não tiver um token definido.",
		savedToken: "Token configurado. Deixe em branco para mantê-lo.",
		tokenPlaceholder: "Digite o token de API do SiYuan (opcional)",
		tokenConfigured: "Token configurado",
		tokenNotSet: "Sem token (opcional)",
		remove: "Remover token ao salvar",
		toolLoading: "Carregamento de ferramentas",
		onDemand: "Sob demanda",
		onDemandHint: "Padrão. O modelo carrega as ferramentas do SiYuan apenas quando precisa, economizando contexto.",
		eager: "Todas de uma vez",
		eagerHint: "Inclui imediatamente todas as ferramentas do SiYuan no prompt; catálogos grandes usam mais contexto.",
		test: "Testar conexão",
		save: "Salvar",
		discard: "Redefinir",
		retry: "Tentar novamente",
		loading: "Carregando configurações de conexão...",
		testing: "Testando conexão...",
		saving: "Salvando...",
		saved: "Configurações de conexão salvas.",
		connected: "Conectado. O SiYuan expõe {count} ferramentas MCP.",
		unavailable: "Não foi possível abrir as configurações de conexão do SiYuan.",
		unavailableHint: "Verifique se o plugin SiYuan está ativado e tente novamente.",
		invalidURL: "Use um endereço HTTPS ou HTTP local terminado em /mcp, sem consulta ou fragmento.",
		invalidToken: "Digite um token de API do SiYuan válido.",
		changedURL: "Digite o token do novo endereço ou remova o token salvo.",
		denied: "O SiYuan negou o acesso. Verifique o token e o acesso ao workspace.",
		timeout: "A conexão com o SiYuan expirou.",
		unreachable: "Não foi possível alcançar o SiYuan. Verifique se ele está em execução e confirme a URL do MCP.",
		noExposedTools: "Conectado, mas o SiYuan ainda não expõe ferramentas MCP. Exponha pelo menos uma ferramenta nas configurações de MCP do SiYuan.",
		saveFailed: "Não foi possível salvar as configurações de conexão. Tente novamente.",
		readOnly: "Estas configurações estão somente leitura no momento e não podem ser alteradas aqui."
	}
};
// src/client/styles.ts
/**
* Settings card stylesheet, injected once per client lifetime. Every rule is scoped under `.syd-root` and colors,
* radii, and surfaces ride DSH design tokens so the card follows light and dark themes.
*/
const STYLES = `
.syd-root {
  --syd-border: var(--dsw-alias-border-l2);
  --syd-border-strong: var(--dsw-alias-border-l3);
  --syd-surface: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2));
  --syd-field: var(--dsw-alias-bg-layer-1);
  --syd-text: var(--dsw-alias-label-primary);
  --syd-muted: var(--dsw-alias-label-secondary);
  --syd-faint: var(--dsw-alias-label-tertiary);
  --syd-accent: var(--dsw-alias-state-business-primary);
  --syd-success: var(--dsw-alias-state-success-primary);
  --syd-danger: var(--dsw-alias-state-error-primary);
  --syd-warn: var(--dsw-alias-state-warn-primary);
  color: var(--syd-text);
  font-size: 13px;
  line-height: 1.5;
}

.syd-root *, .syd-root *::before, .syd-root *::after { box-sizing: border-box; }

.syd-card {
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: 100%;
  max-width: 640px;
  padding: 22px 24px;
  border: 1px solid var(--syd-border);
  border-radius: var(--dsw-radius-lg);
  background: var(--syd-surface);
}

.syd-header {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.syd-mark {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 11px;
  color: var(--syd-accent);
  background: color-mix(in srgb, var(--syd-accent) 11%, transparent);
  border: 1px solid color-mix(in srgb, var(--syd-accent) 20%, transparent);
}

.syd-heading {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1 1 auto;
}

.syd-header .syd-heading { padding-top: 1px; }

.syd-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.syd-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 22px;
  letter-spacing: 0.1px;
  color: var(--syd-text);
}

.syd-subtitle {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--syd-muted);
}

.syd-status { flex: 0 0 auto; margin-left: auto; margin-top: 2px; }

.syd-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.syd-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.syd-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.syd-label {
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  color: var(--syd-text);
}

.syd-hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--syd-muted);
}

.syd-root .syd-input {
  display: flex;
  width: 100%;
  height: 38px;
  gap: 8px;
  padding: 0 12px;
  border: 1px solid var(--syd-border-strong);
  border-radius: 10px;
  background: var(--syd-field);
  transition: border-color 120ms ease, box-shadow 120ms ease;
}

.syd-root .syd-input:hover:not(:focus-within) { border-color: var(--dsw-alias-border-l4); }

.syd-root .syd-input:focus-within {
  border-color: var(--syd-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--syd-accent) 16%, transparent);
}

.syd-root .syd-input input {
  font-size: 13px;
  line-height: 20px;
  color: var(--syd-text);
}

.syd-root .syd-input input::placeholder { color: var(--syd-faint); }

.syd-root .syd-input.syd-mono input {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 12.5px;
  letter-spacing: -0.1px;
}

.syd-root .syd-input.syd-invalid {
  border-color: var(--syd-danger);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--syd-danger) 14%, transparent);
}

.syd-root .syd-input .syd-input-icon {
  display: inline-flex;
  align-items: center;
  color: var(--syd-faint);
}

.syd-segment-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.syd-segment-hint { margin: 0; }

.syd-feedback {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid transparent;
  font-size: 12.5px;
  line-height: 1.5;
  animation: syd-rise 160ms ease-out;
}

.syd-feedback-icon { flex: 0 0 auto; display: inline-flex; margin-top: 1px; }

.syd-feedback[data-tone='success'] {
  color: var(--syd-success);
  background: color-mix(in srgb, var(--syd-success) 9%, transparent);
  border-color: color-mix(in srgb, var(--syd-success) 22%, transparent);
}

.syd-feedback[data-tone='error'] {
  color: var(--syd-danger);
  background: color-mix(in srgb, var(--syd-danger) 8%, transparent);
  border-color: color-mix(in srgb, var(--syd-danger) 22%, transparent);
}

.syd-note {
  margin: 0;
  padding: 9px 12px;
  border-radius: 10px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--syd-warn);
  background: color-mix(in srgb, var(--syd-warn) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--syd-warn) 22%, transparent);
}

.syd-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--syd-border);
}

.syd-actions .syd-spacer { flex: 1 1 auto; }

.syd-root .syd-action-button { border-radius: 10px; font-size: 13px; }

.syd-root .syd-save-button {
  min-width: 88px;
  box-shadow: 0 1px 2px color-mix(in srgb, var(--syd-text) 12%, transparent);
}

.syd-state-card {
  flex-direction: row;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 18px;
  max-width: 640px;
  border: 1px solid var(--syd-border);
  border-radius: var(--dsw-radius-lg);
  background: var(--syd-surface);
}

.syd-state-card .syd-state-body { display: flex; flex-direction: column; gap: 2px; flex: 1 1 auto; min-width: 0; }

.syd-state-title { margin: 0; font-size: 13px; font-weight: 500; color: var(--syd-text); }

.syd-spin { animation: syd-spin 900ms linear infinite; }

@keyframes syd-spin { to { transform: rotate(360deg); } }

@keyframes syd-rise {
  from { opacity: 0; transform: translateY(-3px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (prefers-reduced-motion: reduce) {
  .syd-spin, .syd-feedback { animation: none; }
  .syd-root .syd-input { transition: none; }
}

@media (max-width: 520px) {
  .syd-card { padding: 18px; }
  .syd-actions .syd-spacer { display: none; }
  .syd-status { margin-left: 0; }
}
`;
// src/client/index.tsx
/**
* Browser half of the SiYuan plugin: registers the connection settings copy, injects the card stylesheet, and adds
* the settings card to the SiYuan bundle page slot (`plugins.bundle.config`).
*/
/** Services required from the browser client; missing any keeps this plugin waiting. */
const inject = [
	"slots",
	"locale",
	"configForms",
	"remote",
	"remote.credentials"
];
function injectStyles(css) {
	const element = document.createElement("style");
	element.dataset.dshSiyuanConnector = "settings";
	element.textContent = css;
	document.head.appendChild(element);
	return () => {
		element.remove();
	};
}
/**
* Mount the SiYuan connection settings card and its locale dictionaries.
* @param ctx - browser plugin context.
*/
function apply(ctx) {
	ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), "siyuan: locale");
	ctx.effect(() => injectStyles(STYLES), "siyuan: styles");
	const controller = new SettingsController(ctx);
	ctx.effect(() => () => {
		controller.dispose();
	}, "siyuan: settings controller");
	ctx.effect(() => ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
		name: "plugins.bundle.config",
		key: "dsh-siyuan-connector",
		locale: NS,
		inject: () => ({ controller })
	}, SettingsCard)), "siyuan: settings card");
}
exports.apply = apply;
exports.inject = inject;

    return module.exports;
  }
});