import { DurableObject } from "cloudflare:workers";
import { json, corsHeaders } from "./http.js";

export { AgentHub } from "./hub.js";

// 从请求里取 token 并校验会话，成功返回 { session }，失败返回 { error: Response }
async function getSession(request, env, url) {
    const token = url.searchParams.get("token")
        || (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) {
        return { error: json({ ok: false, error: "missing_token" }, 400, request) };
    }
    const raw = await env.KV.get(`session:${token}`);
    if (!raw) {
        return { error: json({ ok: false, error: "invalid_token" }, 401, request) };
    }
    return { session: JSON.parse(raw) };
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const path = url.pathname;

        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: corsHeaders(request) });
        }

        // ---------- Python 端 WebSocket 接入 ----------
        if (path === "/api/agent") {
            const uid = url.searchParams.get("uid");
            const password = url.searchParams.get("password") || "";
            if (!uid) return json({ ok: false, error: "missing_uid" }, 400, request);

            const stub = env.AGENT.get(env.AGENT.idFromName(uid));
            const client = await stub.connect(password);
            return new Response(null, { status: 101, webSocket: client });
        }

        // ---------- 健康检查 ----------
        if (path === "/api/health") {
            return json({ ok: true, ts: Date.now() }, 200, request);
        }

        // ---------- 登录 ----------
        if (path === "/api/login") {
            if (request.method !== "POST") {
                return json({ ok: false, error: "method_not_allowed" }, 405, request);
            }

            let body = {};
            try { body = await request.json(); } catch {}
            const uid = (body.uid || url.searchParams.get("uid") || "").trim().toUpperCase();
            const password = body.password ?? url.searchParams.get("password") ?? "";

            if (!uid) return json({ ok: false, error: "missing_uid" }, 400, request);

            const stub = env.AGENT.get(env.AGENT.idFromName(uid));
            const r = await stub.verify(password);
            if (!r.ok) {
                const status = r.error === "device_offline" ? 503 : 401;
                return json({ ok: false, error: r.error }, status, request);
            }

            const token = crypto.randomUUID();
            await env.KV.put(`session:${token}`, JSON.stringify({ uid }), {
                expirationTtl: 3600
            });
            return json({ ok: true, uid, token, expiresIn: 3600 }, 200, request);
        }

        // ---------- 当前登录态 ----------
        if (path === "/api/whoami") {
            const token = url.searchParams.get("token")
                || (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
            if (!token) {
                return json({ ok: true, login: false, status: "logout", uid: null }, 200, request);
            }
            const raw = await env.KV.get(`session:${token}`);
            if (!raw) {
                return json({ ok: true, login: false, status: "token_expired", uid: null }, 200, request);
            }
            return json({ ok: true, login: true, status: "login", uid: JSON.parse(raw).uid }, 200, request);
        }

        // ---------- 登出 ----------
        if (path === "/api/logout") {
            const token = url.searchParams.get("token");
            if (!token) return json({ ok: false, error: "missing_token" }, 400, request);
            await env.KV.delete(`session:${token}`);
            return json({ ok: true }, 200, request);
        }

        // ---------- 新建文件 ----------
        if (path === "/api/file/new") {
            if (request.method !== "POST") {
                return json({ ok: false, error: "method_not_allowed" }, 405, request);
            }
            const { session, error } = await getSession(request, env, url);
            if (error) return error;

            const filename = url.searchParams.get("filename") || "";
            const dir = url.searchParams.get("dir") || ".";
            if (!filename) return json({ ok: false, error: "missing_filename" }, 400, request);

            const stub = env.AGENT.get(env.AGENT.idFromName(session.uid));
            const r = await stub.command("touch", `${dir}/${filename}`);
            return json(r, r.ok ? 200 : 409, request);
        }

        // ---------- 新建文件夹 ----------
        if (path === "/api/dir/new") {
            if (request.method !== "POST") {
                return json({ ok: false, error: "method_not_allowed" }, 405, request);
            }
            const { session, error } = await getSession(request, env, url);
            if (error) return error;

            const dirname = url.searchParams.get("dirname") || "";
            const dir = url.searchParams.get("dir") || ".";
            if (!dirname) return json({ ok: false, error: "missing_dirname" }, 400, request);

            const stub = env.AGENT.get(env.AGENT.idFromName(session.uid));
            const r = await stub.command("mkdir", `${dir}/${dirname}`);
            return json(r, r.ok ? 200 : 409, request);
        }

        // ---------- 重命名文件 ----------
        if (path === "/api/file/rename") {
            if (request.method !== "POST") {
                return json({ ok: false, error: "method_not_allowed" }, 405, request);
            }
            const { session, error } = await getSession(request, env, url);
            if (error) return error;

            const oldname = url.searchParams.get("oldname") || "";
            const newname = url.searchParams.get("newname") || "";
            const dir = url.searchParams.get("dir") || ".";
            if (!oldname || !newname) {
                return json({ ok: false, error: "missing_oldname_or_newname" }, 400, request);
            }

            const stub = env.AGENT.get(env.AGENT.idFromName(session.uid));
            const r = await stub.command("rename", `${dir}/${oldname}`, `${dir}/${newname}`);
            return json(r, r.ok ? 200 : 409, request);
        }

        // ---------- 重命名文件夹 ----------
        if (path === "/api/dir/rename") {
            if (request.method !== "POST") {
                return json({ ok: false, error: "method_not_allowed" }, 405, request);
            }
            const { session, error } = await getSession(request, env, url);
            if (error) return error;

            const oldname = url.searchParams.get("oldname") || "";
            const newname = url.searchParams.get("newname") || "";
            const dir = url.searchParams.get("dir") || ".";
            if (!oldname || !newname) {
                return json({ ok: false, error: "missing_oldname_or_newname" }, 400, request);
            }

            const stub = env.AGENT.get(env.AGENT.idFromName(session.uid));
            const r = await stub.command("rename", `${dir}/${oldname}`, `${dir}/${newname}`);
            return json(r, r.ok ? 200 : 409, request);
        }

        // ---------- 删除文件 ----------
        if (path === "/api/file/delete") {
            if (!["POST", "DELETE"].includes(request.method)) {
                return json({ ok: false, error: "method_not_allowed" }, 405, request);
            }
            const { session, error } = await getSession(request, env, url);
            if (error) return error;

            const p = url.searchParams.get("path") || "";
            if (!p) return json({ ok: false, error: "missing_path" }, 400, request);

            const stub = env.AGENT.get(env.AGENT.idFromName(session.uid));
            const r = await stub.command("delete_file", p);
            return json(r, r.ok ? 200 : 409, request);
        }

        // ---------- 删除文件夹 ----------
        if (path === "/api/dir/delete") {
            if (!["POST", "DELETE"].includes(request.method)) {
                return json({ ok: false, error: "method_not_allowed" }, 405, request);
            }
            const { session, error } = await getSession(request, env, url);
            if (error) return error;

            const p = url.searchParams.get("path") || "";
            if (!p) return json({ ok: false, error: "missing_path" }, 400, request);

            const stub = env.AGENT.get(env.AGENT.idFromName(session.uid));
            const r = await stub.command("delete_dir", p);
            return json(r, r.ok ? 200 : 409, request);
        }

        // ---------- 文件读写 ----------
        if (path === "/api/file") {
            const allowed = ["GET", "PUT"];
            if (!allowed.includes(request.method)) {
                return json({ ok: false, error: "method_not_allowed" }, 405, request);
            }

            const { session, error } = await getSession(request, env, url);
            if (error) return error;

            const filePath = url.searchParams.get("path") || "";
            if (!filePath) return json({ ok: false, error: "missing_path" }, 400, request);

            const stub = env.AGENT.get(env.AGENT.idFromName(session.uid));

            if (request.method === "GET") {
                const r = await stub.command("read", filePath);
                return json(r, r.ok ? 200 : 502, request);
            }
            if (request.method === "PUT") {
                const content = await request.text();
                const r = await stub.command("write", filePath, content);
                return json(r, r.ok ? 200 : 502, request);
            }
        }

        // ---------- 列目录 ----------
        if (path === "/api/list") {
            const { session, error } = await getSession(request, env, url);
            if (error) return error;

            const dir = url.searchParams.get("path") || ".";
            const stub = env.AGENT.get(env.AGENT.idFromName(session.uid));
            const r = await stub.command("list", dir);
            return json(r, r.ok ? 200 : 502, request);
        }

        return json({ ok: false, error: "not_found" }, 404, request);
    }
};