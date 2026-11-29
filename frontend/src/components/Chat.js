import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, errorMessage, formatDate } from "../api";
import { useAuth } from "../auth";

function Conversation({ id, me }) {
    const [messages, setMessages] = useState([]);
    const [text, setText] = useState("");
    const [notice, setNotice] = useState(null);
    const [error, setError] = useState("");
    const boxRef = useRef(null);

    const load = () =>
        api.get(`/chat/conversations/${id}/messages`)
            .then((r) => setMessages(r.data.items))
            .catch((e) => setError(errorMessage(e)));

    useEffect(() => {
        setMessages([]);
        load();
        const t = setInterval(load, 3000);
        return () => clearInterval(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    useEffect(() => {
        if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight;
    }, [messages.length]);

    const send = async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        setNotice(null);
        try {
            const res = await api.post(`/chat/conversations/${id}/messages`, { text });
            setText("");
            const notes = [res.data.notice, res.data.redacted].filter(Boolean);
            if (notes.length) setNotice(notes.join(" "));
            load();
        } catch (err) {
            setError(errorMessage(err));
        }
    };

    return (
        <div>
            {error && <div className="alert alert-danger">{error}</div>}
            <div className="dh-chat-box" ref={boxRef}>
                {!messages.length && <p className="text-muted small">No messages yet. Say hello!</p>}
                {messages.map((m) => {
                    const mine = String(m.sender) === String(me.id);
                    return (
                        <div key={m._id} className={`dh-msg ${mine ? "dh-msg-mine" : "dh-msg-theirs"}`}>
                            <div>{m.text}</div>
                            <div className={`small ${mine ? "text-light" : "text-muted"}`} style={{ opacity: 0.8 }}>
                                {formatDate(m.createdAt)}
                                {m.redactions?.length ? " · contact details hidden" : ""}
                                {mine && m.flags?.length ? " · flagged by scam detector" : ""}
                            </div>
                            {m.warnings?.map((w) => (
                                <div key={w} className="dh-warning text-dark">⚠ {w}</div>
                            ))}
                        </div>
                    );
                })}
            </div>
            {notice && <div className="alert alert-warning py-2 mt-2 mb-0 small">{notice}</div>}
            <form onSubmit={send} className="input-group mt-2">
                <input className="form-control" placeholder="Type a message" value={text} onChange={(e) => setText(e.target.value)} />
                <button className="btn btn-danger">Send</button>
            </form>
            <div className="small text-muted mt-1">
                Messages are scanned for common property-scam scripts, and phone numbers, emails and UPI IDs are hidden to keep you on the platform.
            </div>
        </div>
    );
}

export function Chat() {
    const { id } = useParams();
    const { user } = useAuth();
    const [convos, setConvos] = useState([]);
    const [error, setError] = useState("");

    useEffect(() => {
        const load = () => api.get("/chat/conversations").then((r) => setConvos(r.data.items)).catch((e) => setError(errorMessage(e)));
        load();
        const t = setInterval(load, 5000);
        return () => clearInterval(t);
    }, []);

    const other = (c) => (String(c.buyer?._id) === String(user.id) ? c.owner?.name : c.buyer?.name);

    return (
        <div className="dh-page py-4">
            <div className="container">
                <h2>Chat</h2>
                {error && <div className="alert alert-danger">{error}</div>}
                <div className="row g-3">
                    <div className="col-md-4">
                        <div className="list-group">
                            {convos.map((c) => (
                                <Link key={c._id} to={`/chat/${c._id}`} className={`list-group-item list-group-item-action ${c._id === id ? "active bg-danger border-danger" : ""}`}>
                                    <div className="fw-bold">{c.property?.title}</div>
                                    <div className="small">with {other(c)}</div>
                                </Link>
                            ))}
                            {!convos.length && <div className="text-muted small">No conversations yet. Open a listing and click "Chat with owner".</div>}
                        </div>
                    </div>
                    <div className="col-md-8">{id ? <Conversation id={id} me={user} /> : <p className="text-muted">Select a conversation.</p>}</div>
                </div>
            </div>
        </div>
    );
}
