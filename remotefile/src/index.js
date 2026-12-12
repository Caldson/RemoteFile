import { DurableObject } from "cloudflare:workers";
import { json, corsHeaders } from "./http.js";

/**
 * Welcome to Cloudflare Workers! This is your first Durable Objects application.
 *
 * - Run `npm run dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your Durable Object in action
 * - Run `npm run deploy` to publish your application
 *
 * Learn more at https://developers.cloudflare.com/durable-objects
 */

/**
 * Env provides a mechanism to reference bindings declared in wrangler.jsonc within JavaScript
 *
 * @typedef {Object} Env
 * @property {DurableObjectNamespace} MY_DURABLE_OBJECT - The Durable Object namespace binding
 */

/** A Durable Object's behavior is defined in an exported Javascript class */
export class MyDurableObject extends DurableObject {
	/**
	 * The constructor is invoked once upon creation of the Durable Object, i.e. the first call to
	 * 	`DurableObjectStub::get` for a given identifier (no-op constructors can be omitted)
	 *
	 * @param {DurableObjectState} ctx - The interface for interacting with Durable Object state
	 * @param {Env} env - The interface to reference bindings declared in wrangler.jsonc
	 */
	constructor(ctx, env) {
		super(ctx, env);
	}

	/**
	 * The Durable Object exposes an RPC method sayHello which will be invoked when a Durable
	 *  Object instance receives a request from a Worker via the same method invocation on the stub
	 *
	 * @param {string} name - The name provided to a Durable Object instance from a Worker
	 * @returns {Promise<string>} The greeting to be sent back to the Worker
	 */
	async sayHello(name) {
		return `Hello, ${name}!`;
	}
}

export default {
	/**
	 * This is the standard fetch handler for a Cloudflare Worker
	 *
	 * @param {Request} request - The request submitted to the Worker from the client
	 * @param {Env} env - The interface to reference bindings declared in wrangler.jsonc
	 * @param {ExecutionContext} ctx - The execution context of the Worker
	 * @returns {Promise<Response>} The response to be sent back to the client
	 */
	async fetch(request, env) {
		const url = new URL(request.url);
		const path = url.pathname;

		if (path === "/api/health") {
			return json({ ok: true, ts: Date.now() }, 200, request);
		}
		if (path === "/api/login") {
			if (request.method !== "POST") {
				return json({ ok: false, error: "method not allowed" }, 405, request);
			}
			const uid = url.searchParams.get("uid");
			const password = url.searchParams.get("password");
			if (!uid) {
				return json({ ok: false, error: "missing_uid" }, 400, request);
			}
			if (!env.KV.get(`user:${uid}`)) {
				return json({ ok: false, error: "invalid_uid" }, 400, request);
			}
			if (!password && env.KV.get(`user:${uid}`).passwordrequired) {
				return json({ ok: false, error: "missing_password" }, 400, request); // 不拦截未设置密码的用户
			} else {
				const token = crypto.randomUUID();
				await env.KV.put(`session:${token}`, JSON.stringify({ uid: uid }), {
					expirationTtl: 3600
				});

				return json({
					ok: true,
					uid: uid,
					token: token
				})
			}
		}
		if (path === "/api/logout") {
			const token = url.searchParams.get("token");
			if (!token) {
				return json({ ok: false, error: "missing_token" }, 400, request);
			}
			await env.KV.delete(`session:${token}`);
			return json({ ok: true });
		}
		if (path === "/api/file") {
			const allowed_methods = ["GET", "PUT", "DELETE"];
			if (!allowed_methods.includes(request.method)) {
				return json({ ok: false, error: "method not allowed" }, 405, request);
			}
			const token = url.searchParams.get("token");
			if (!token) {
				return json({ ok: false, error: "missing_token" }, 400, request);
			}
			const session = JSON.parse(await env.KV.get(`session:${token}`));
			if (!session) {
				return json({ ok: false, error: "invalid_token" }, 400, request);
			}
			if (request.method === "GET") {
			}
			if (request.method === "PUT") {
			}
			if (request.method === "DELETE") {
			}
		}
	}
};
