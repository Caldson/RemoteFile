import { DurableObject } from "cloudflare:workers";

export class AgentHub extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        this.ws = null;
        this.password = "";
        this.pending = new Map();
    }

    // Python 连入：/api/agent?uid=xxx&password=yyy
    async connect(password) {
        this.password = password || "";
        const pair = new WebSocketPair();
        const [client, server] = Object.values(pair);
        server.accept();
        this.ws = server;

        server.addEventListener("message", (evt) => {
            let m;
            try { m = JSON.parse(evt.data); } catch { return; }
            const cb = this.pending.get(m.id);
            if (cb) cb(m);
        });
        server.addEventListener("close", () => { this.ws = null; });
        server.addEventListener("error", () => { this.ws = null; });

        return client;
    }

    // 校验密码
    async verify(password) {
        if (!this.ws) return { ok: false, error: "device_offline" };
        if (this.password && password !== this.password) {
            return { ok: false, error: "wrong_password" };
        }
        return { ok: true };
    }

    // 下发指令
    async command(op, path, content) {
        if (!this.ws) return { ok: false, error: "device_offline" };
        const id = crypto.randomUUID();
        const payload = { id, op, path, content };

        return await new Promise((resolve) => {
            const timer = setTimeout(() => {
                this.pending.delete(id);
                resolve({ ok: false, error: "timeout" });
            }, 30000);
            this.pending.set(id, (d) => {
                clearTimeout(timer);
                this.pending.delete(id);
                resolve(d);
            });
            this.ws.send(JSON.stringify(payload));
        });
    }
}