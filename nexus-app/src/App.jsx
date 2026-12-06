
import React, { useEffect, useState, useCallback } from "react";

const API_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8001";

const PAIRS = ["EUR/USD", "GBP/USD", "USD/JPY", "XAU/USD", "BTC/USD"];

const readStore = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

async function api(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, options);

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Request failed: ${response.status}`);
  }

  if (response.status === 204) return null;

  const type = response.headers.get("content-type");
  return type?.includes("application/json")
    ? response.json()
    : response.text();
}

function App() {
  const [theme, setTheme] = useState(
    () => localStorage.getItem("nexus_theme") || "dark"
  );

  const [activeTab, setActiveTab] = useState("feed");
  const [posts, setPosts] = useState([]);
  const [reels, setReels] = useState([]);
  const [username, setUsername] = useState(
    () => localStorage.getItem("nexus_username") || "Trader"
  );

  const [liked, setLiked] = useState(() => readStore("nexus_liked", []));
  const [saved, setSaved] = useState(() => readStore("nexus_saved", []));
  const [following, setFollowing] = useState(
    () => readStore("nexus_following", [])
  );

  const [online, setOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [scanPair, setScanPair] = useState("EUR/USD");
  const [scanResult, setScanResult] = useState(null);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("nexus_theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("nexus_username", username);
  }, [username]);

  useEffect(() => {
    localStorage.setItem("nexus_liked", JSON.stringify(liked));
  }, [liked]);

  useEffect(() => {
    localStorage.setItem("nexus_saved", JSON.stringify(saved));
  }, [saved]);

  useEffect(() => {
    localStorage.setItem("nexus_following", JSON.stringify(following));
  }, [following]);

  const showNotice = (message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);

    const results = await Promise.allSettled([
      api("/api/system/status"),
      api("/api/community/posts"),
      api("/api/community/reels"),
    ]);

    if (results[0].status === "fulfilled") {
      setOnline(true);
    } else {
      setOnline(false);
    }

    if (results[1].status === "fulfilled") {
      const data = results[1].value;
      setPosts(Array.isArray(data) ? data : data?.posts || []);
    }

    if (results[2].status === "fulfilled") {
      const data = results[2].value;
      setReels(Array.isArray(data) ? data : data?.reels || []);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const createPost = async (formData) => {
    try {
      formData.append("username", username);

      const result = await api("/api/community/posts", {
        method: "POST",
        body: formData,
      });

      if (result && typeof result === "object") {
        setPosts((current) => [result, ...current]);
      } else {
        await loadData();
      }

      showNotice("Your post has been published.");
    } catch (error) {
      showNotice(`Could not publish post: ${error.message}`);
    }
  };

  const createReel = async (formData) => {
    try {
      formData.append("username", username);

      await api("/api/community/reels", {
        method: "POST",
        body: formData,
      });

      await loadData();
      showNotice("Your reel has been uploaded.");
    } catch (error) {
      showNotice(`Could not upload reel: ${error.message}`);
    }
  };

  const toggleLike = async (post) => {
    const id = post.id;
    const isLiked = liked.includes(id);

    setLiked((current) =>
      isLiked ? current.filter((item) => item !== id) : [...current, id]
    );

    setPosts((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              likes_count: Math.max(
                0,
                (item.likes_count || 0) + (isLiked ? -1 : 1)
              ),
            }
          : item
      )
    );

    try {
      await api(
        `/api/community/posts/${id}/like?action=${isLiked ? "unlike" : "like"}`,
        { method: "POST" }
      );
    } catch {
      setLiked((current) =>
        isLiked ? [...current, id] : current.filter((item) => item !== id)
      );
      await loadData();
      showNotice("Could not update like.");
    }
  };

  const toggleSave = (id) => {
    setSaved((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    );
  };

  const toggleFollow = (name) => {
    setFollowing((current) =>
      current.includes(name)
        ? current.filter((item) => item !== name)
        : [...current, name]
    );
  };

  const addReply = async (postId, content) => {
    if (!content.trim()) return;

    try {
      await api(`/api/community/posts/${postId}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, content }),
      });

      await loadData();
      showNotice("Reply posted.");
    } catch (error) {
      showNotice(`Could not post reply: ${error.message}`);
    }
  };

  const runScan = async () => {
    setScanning(true);
    setScanResult(null);

    try {
      const result = await api(
        `/api/scan/${encodeURIComponent(scanPair)}`
      );
      setScanResult(result);
    } catch (error) {
      showNotice(`Scan unavailable: ${error.message}`);
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="nexus-app">
      <style>{styles}</style>

      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">N</div>
          <div>
            <strong>NEXUS</strong>
            <span>TRADING NETWORK</span>
          </div>
        </div>

        <div className="workspace-label">WORKSPACE</div>

        <nav className="side-nav">
          <NavButton
            icon="◫"
            label="Feed"
            active={activeTab === "feed"}
            onClick={() => setActiveTab("feed")}
          />
          <NavButton
            icon="▷"
            label="Reels"
            active={activeTab === "reels"}
            onClick={() => setActiveTab("reels")}
          />
          <NavButton
            icon="◎"
            label="Community"
            active={activeTab === "community"}
            onClick={() => setActiveTab("community")}
          />
          <NavButton
            icon="⌁"
            label="AI Scan"
            active={activeTab === "scan"}
            onClick={() => setActiveTab("scan")}
          />
        </nav>

        <div className="sidebar-bottom">
          <div className="network-status">
            <span className={`status-dot ${online ? "online" : ""}`} />
            <div>
              <strong>{online ? "System online" : "System offline"}</strong>
              <small>{online ? "Connected to NEXUS" : "Backend unavailable"}</small>
            </div>
          </div>

          <div className="profile-mini">
            <Avatar name={username} />
            <div className="profile-info">
              <strong>{username}</strong>
              <small>Trader account</small>
            </div>
            <span className="profile-menu">•••</span>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="mobile-brand">
            <div className="brand-mark">N</div>
            <strong>NEXUS</strong>
          </div>

          <div className="breadcrumb">
            <span>Workspace</span>
            <span>/</span>
            <strong>
              {activeTab === "feed"
                ? "Feed"
                : activeTab === "reels"
                ? "Reels"
                : activeTab === "community"
                ? "Community"
                : "AI Scan"}
            </strong>
          </div>

          <div className="topbar-actions">
            <button
              className="icon-button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              title="Switch theme"
            >
              {theme === "dark" ? "☀" : "☾"}
            </button>
            <div className="top-avatar">
              <Avatar name={username} />
            </div>
          </div>
        </header>

        <div className="content">
          {activeTab === "feed" && (
            <FeedView
              posts={posts}
              loading={loading}
              username={username}
              setUsername={setUsername}
              liked={liked}
              saved={saved}
              onLike={toggleLike}
              onSave={toggleSave}
              onReply={addReply}
              onCreatePost={createPost}
              onRefresh={loadData}
            />
          )}

          {activeTab === "reels" && (
            <ReelsView
              reels={reels}
              loading={loading}
              onCreateReel={createReel}
            />
          )}

          {activeTab === "community" && (
            <CommunityView
              posts={posts}
              following={following}
              onFollow={toggleFollow}
            />
          )}

          {activeTab === "scan" && (
            <ScanView
              pair={scanPair}
              setPair={setScanPair}
              result={scanResult}
              scanning={scanning}
              onScan={runScan}
            />
          )}
        </div>

        <footer className="footer">
          <span>© 2026 NEXUS</span>
          <span>Trade together. Grow together.</span>
          <span className="footer-live">
            <span className={`status-dot ${online ? "online" : ""}`} />
            {online ? "Connected" : "Offline"}
          </span>
        </footer>
      </main>

      <nav className="mobile-nav">
        {[
          ["feed", "◫", "Feed"],
          ["reels", "▷", "Reels"],
          ["community", "◎", "Community"],
          ["scan", "⌁", "AI Scan"],
        ].map(([tab, icon, label]) => (
          <button
            key={tab}
            className={activeTab === tab ? "mobile-active" : ""}
            onClick={() => setActiveTab(tab)}
          >
            <span>{icon}</span>
            <small>{label}</small>
          </button>
        ))}
      </nav>

      {notice && <div className="toast">{notice}</div>}
    </div>
  );
}

function NavButton({ icon, label, active, onClick }) {
  return (
    <button className={`nav-button ${active ? "active" : ""}`} onClick={onClick}>
      <span className="nav-icon">{icon}</span>
      <span>{label}</span>
      {active && <span className="nav-indicator" />}
    </button>
  );
}

function Avatar({ name = "Trader", size = "normal" }) {
  const initials = name
    .split(" ")
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return <div className={`avatar ${size}`}>{initials || "T"}</div>;
}

function FeedView({
  posts,
  loading,
  username,
  setUsername,
  liked,
  saved,
  onLike,
  onSave,
  onReply,
  onCreatePost,
  onRefresh,
}) {
  const [showComposer, setShowComposer] = useState(false);

  return (
    <section>
      <PageHeading
        eyebrow="NEXUSGRAM · COMMUNITY"
        title="Community feed"
        description="Ideas, market discussions and trading experiences."
      />

      <div className="feed-layout">
        <div className="feed-main">
          <div className="composer-card">
            <div className="composer-top">
              <Avatar name={username} />
              <button
                className="composer-trigger"
                onClick={() => setShowComposer(!showComposer)}
              >
                What is happening in your market?
              </button>
            </div>

            {showComposer && (
              <PostComposer
                onSubmit={async (data) => {
                  await onCreatePost(data);
                  setShowComposer(false);
                }}
              />
            )}

            <div className="composer-bottom">
              <span className="composer-hint">Share your market perspective</span>
              <button
                className="primary-button small"
                onClick={() => setShowComposer(!showComposer)}
              >
                + Create post
              </button>
            </div>
          </div>

          <div className="feed-toolbar">
            <strong>Latest discussions</strong>
            <button className="text-button" onClick={onRefresh}>
              ↻ Refresh
            </button>
          </div>

          {loading ? (
            <div className="empty-card">Loading community feed...</div>
          ) : posts.length === 0 ? (
            <EmptyState
              icon="◫"
              title="Nothing here yet"
              description="Be the first trader to share an idea with the community."
            />
          ) : (
            posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                liked={liked.includes(post.id)}
                saved={saved.includes(post.id)}
                onLike={() => onLike(post)}
                onSave={() => onSave(post.id)}
                onReply={onReply}
              />
            ))
          )}
        </div>

        <aside className="feed-sidebar">
          <MarketCard />
          <div className="side-info-card">
            <span className="card-eyebrow">YOUR PROFILE</span>
            <h3>Trader identity</h3>
            <label className="field-label">Display name</label>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Your trader name"
              maxLength={30}
            />
            <small>Your name appears on community posts.</small>
          </div>

          <div className="side-info-card">
            <span className="card-eyebrow">COMMUNITY GUIDELINES</span>
            <h3>Keep it professional.</h3>
            <p>
              Share ideas, explain your analysis and respect other traders.
              Never present speculation as guaranteed profit.
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
}

function PostComposer({ onSubmit }) {
  const [content, setContent] = useState("");
  const [pair, setPair] = useState("EUR/USD");
  const [direction, setDirection] = useState("neutral");
  const [image, setImage] = useState(null);
  const [sending, setSending] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!content.trim() || sending) return;

    const data = new FormData();
    data.append("content", content);
    data.append("pair", pair);
    data.append("direction", direction);
    if (image) data.append("image", image);

    setSending(true);
    await onSubmit(data);
    setContent("");
    setImage(null);
    setSending(false);
  };

  return (
    <form className="composer-form" onSubmit={submit}>
      <textarea
        value={content}
        onChange={(event) => setContent(event.target.value)}
        placeholder="Share your analysis, thoughts or market update..."
        rows={4}
        required
      />

      <div className="composer-fields">
        <select value={pair} onChange={(event) => setPair(event.target.value)}>
          {PAIRS.map((item) => <option key={item}>{item}</option>)}
        </select>

        <select
          value={direction}
          onChange={(event) => setDirection(event.target.value)}
        >
          <option value="neutral">Market view</option>
          <option value="bullish">Bullish</option>
          <option value="bearish">Bearish</option>
        </select>

        <label className="file-label">
          + Image
          <input
            type="file"
            accept="image/*"
            onChange={(event) => setImage(event.target.files?.[0] || null)}
          />
        </label>
      </div>

      {image && <small className="file-name">{image.name}</small>}

      <div className="composer-submit">
        <button
          className="primary-button"
          type="submit"
          disabled={!content.trim() || sending}
        >
          {sending ? "Publishing..." : "Publish post"}
        </button>
      </div>
    </form>
  );
}

function PostCard({ post, liked, saved, onLike, onSave, onReply }) {
  const [replyOpen, setReplyOpen] = useState(false);
  const [reply, setReply] = useState("");

  const name = post.username || post.author || "Trader";
  const direction = (post.direction || "neutral").toLowerCase();

  return (
    <article className="post-card">
      <div className="post-header">
        <Avatar name={name} />
        <div className="post-author">
          <strong>{name}</strong>
          <small>
            {post.created_at
              ? new Date(post.created_at).toLocaleString()
              : "NEXUS community"}
          </small>
        </div>
        <button className="more-button" aria-label="More options">•••</button>
      </div>

      {post.pair && (
        <div className="post-tags">
          <span className="pair-tag">{post.pair}</span>
          <span className={`direction-tag ${direction}`}>
            {direction}
          </span>
        </div>
      )}

      <p className="post-content">{post.content || post.text}</p>

      {post.image_url && (
        <img className="post-image" src={post.image_url} alt="Post attachment" />
      )}

      <div className="post-stats">
        <span>{post.likes_count || 0} likes</span>
        <span>{post.replies?.length || post.replies_count || 0} replies</span>
      </div>

      <div className="post-actions">
        <button className={liked ? "action-selected" : ""} onClick={onLike}>
          {liked ? "♥" : "♡"} Like
        </button>
        <button onClick={() => setReplyOpen(!replyOpen)}>▢ Reply</button>
        <button
          className={saved ? "action-selected" : ""}
          onClick={onSave}
        >
          {saved ? "★ Saved" : "☆ Save"}
        </button>
      </div>

      {replyOpen && (
        <form
          className="reply-form"
          onSubmit={(event) => {
            event.preventDefault();
            onReply(post.id, reply);
            setReply("");
          }}
        >
          <input
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            placeholder="Write a reply..."
          />
          <button className="primary-button small" type="submit">
            Send
          </button>
        </form>
      )}
    </article>
  );
}

function ReelsView({ reels, loading, onCreateReel }) {
  const [caption, setCaption] = useState("");
  const [video, setVideo] = useState(null);
  const [sending, setSending] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!video || sending) return;

    const data = new FormData();
    data.append("caption", caption);
    data.append("video", video);

    setSending(true);
    await onCreateReel(data);
    setCaption("");
    setVideo(null);
    setSending(false);
  };

  return (
    <section>
      <PageHeading
        eyebrow="NEXUSGRAM · SHORT VIDEOS"
        title="Trading reels"
        description="Quick lessons, market breakdowns and trading moments."
      />

      <form className="upload-card" onSubmit={submit}>
        <div>
          <span className="card-eyebrow">CREATE CONTENT</span>
          <h3>Share a trading moment</h3>
          <p>Upload a short video for the NEXUS community.</p>
        </div>

        <input
          type="text"
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          placeholder="Write a caption..."
        />

        <input
          type="file"
          accept="video/*"
          onChange={(event) => setVideo(event.target.files?.[0] || null)}
        />

        <button className="primary-button" disabled={!video || sending}>
          {sending ? "Uploading..." : "Upload reel"}
        </button>
      </form>

      {loading ? (
        <div className="empty-card">Loading reels...</div>
      ) : reels.length === 0 ? (
        <EmptyState
          icon="▷"
          title="No reels yet"
          description="Your trading videos will appear here."
        />
      ) : (
        <div className="reels-grid">
          {reels.map((reel) => (
            <article className="reel-card" key={reel.id}>
              {reel.video_url ? (
                <video src={reel.video_url} controls />
              ) : (
                <div className="reel-placeholder">▷</div>
              )}
              <div className="reel-caption">
                <strong>{reel.username || "Trader"}</strong>
                <p>{reel.caption}</p>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function CommunityView({ posts, following, onFollow }) {
  const members = [
    ...new Set(posts.map((post) => post.username || post.author).filter(Boolean)),
  ];

  return (
    <section>
      <PageHeading
        eyebrow="NEXUSGRAM · NETWORK"
        title="Your community"
        description="Connect with traders sharing ideas and market experiences."
      />

      <div className="community-banner">
        <div>
          <span className="card-eyebrow">YOUR NETWORK</span>
          <h2>Better together.</h2>
          <p>Build connections through knowledge and shared experience.</p>
        </div>
        <div className="network-symbol">◎</div>
      </div>

      <div className="section-heading">
        <h3>Traders in your network</h3>
        <span>{members.length} discovered</span>
      </div>

      {members.length === 0 ? (
        <EmptyState
          icon="◎"
          title="Your network starts here"
          description="Traders will appear here when they share community posts."
        />
      ) : (
        <div className="members-grid">
          {members.map((member) => (
            <div className="member-card" key={member}>
              <Avatar name={member} size="large" />
              <strong>{member}</strong>
              <small>NEXUS trader</small>
              <button
                className={
                  following.includes(member)
                    ? "secondary-button"
                    : "primary-button"
                }
                onClick={() => onFollow(member)}
              >
                {following.includes(member) ? "Following" : "Follow"}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function ScanView({ pair, setPair, result, scanning, onScan }) {
  return (
    <section>
      <PageHeading
        eyebrow="NEXUS · INTELLIGENCE"
        title="AI market scan"
        description="Request a market analysis from your NEXUS backend."
      />

      <div className="scan-layout">
        <div className="scan-card">
          <span className="card-eyebrow">MARKET ANALYSIS</span>
          <h2>What is the market doing?</h2>
          <p>Select an instrument to request its latest scan.</p>

          <label className="field-label">Trading instrument</label>
          <select
            className="scan-select"
            value={pair}
            onChange={(event) => setPair(event.target.value)}
          >
            {PAIRS.map((item) => <option key={item}>{item}</option>)}
          </select>

          <button
            className="primary-button scan-button"
            onClick={onScan}
            disabled={scanning}
          >
            {scanning ? "Analysing market..." : "⌁ Run AI scan"}
          </button>

          <small className="disclaimer">
            AI analysis is informational, not a guarantee of trading results.
          </small>
        </div>

        <div className="scan-result">
          <span className="card-eyebrow">SCAN RESULTS</span>
          <h3>{result ? pair : "Awaiting analysis"}</h3>

          {!result && !scanning && (
            <div className="result-placeholder">
              <span>⌁</span>
              <p>Your market analysis will appear here.</p>
            </div>
          )}

          {scanning && <div className="result-placeholder">Analysing...</div>}

          {result && (
            <pre className="result-json">
              {JSON.stringify(result, null, 2)}
            </pre>
          )}
        </div>
      </div>
    </section>
  );
}

function MarketCard() {
  return (
    <div className="side-info-card">
      <span className="card-eyebrow">MARKET WATCHLIST</span>
      <h3>Instruments</h3>
      {PAIRS.map((pair) => (
        <div className="watch-row" key={pair}>
          <span className="watch-icon">◈</span>
          <strong>{pair}</strong>
          <span className="watch-arrow">↗</span>
        </div>
      ))}
      <small>Live prices are not displayed in this watchlist.</small>
    </div>
  );
}

function PageHeading({ eyebrow, title, description }) {
  return (
    <div className="page-heading">
      <span className="card-eyebrow">{eyebrow}</span>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  );
}

function EmptyState({ icon, title, description }) {
  return (
    <div className="empty-card">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

/* =====================================================
   NEXUS DESIGN SYSTEM — CSS
   All styling lives inside this App.jsx file.
===================================================== */

const styles = `
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Space+Grotesk:wght@400;500;600;700&display=swap');

:root {
  font-family: 'DM Sans', sans-serif;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
  --accent: #8b7cff;
  --accent-strong: #7563f5;
  --green: #20bd8a;
  --red: #ed6478;
  --radius: 15px;
}

:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #0c0d12;
  --sidebar: #101117;
  --surface: #151720;
  --surface-2: #1a1d28;
  --surface-hover: #202331;
  --border: #272a36;
  --text: #f0f0f6;
  --muted: #9295a6;
  --subtle: #686c7e;
  --shadow: 0 12px 35px rgba(0,0,0,.16);
}

:root[data-theme="light"] {
  color-scheme: light;
  --bg: #f5f6fa;
  --sidebar: #ffffff;
  --surface: #ffffff;
  --surface-2: #f1f2f8;
  --surface-hover: #e9eaf2;
  --border: #e5e6ee;
  --text: #191a25;
  --muted: #737589;
  --subtle: #999bad;
  --shadow: 0 12px 35px rgba(25,25,50,.06);
}

* { box-sizing: border-box; }

body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  transition: background .2s, color .2s;
}

button, input, textarea, select { font: inherit; }
button { cursor: pointer; }
button:disabled { opacity: .55; cursor: not-allowed; }

.nexus-app { min-height: 100vh; background: var(--bg); }

.sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  width: 245px;
  background: var(--sidebar);
  border-right: 1px solid var(--border);
  padding: 27px 18px 18px;
  display: flex;
  flex-direction: column;
  z-index: 10;
}

.brand { display: flex; align-items: center; gap: 12px; padding: 0 9px 42px; }
.brand-mark {
  width: 39px; height: 39px; border-radius: 12px;
  background: linear-gradient(135deg,#9a8cff,#6550e9);
  display: grid; place-items: center; color: white;
  font: 700 22px 'Space Grotesk'; box-shadow: 0 5px 20px #7966f544;
}
.brand strong { display: block; font: 700 19px 'Space Grotesk'; letter-spacing: 1.5px; }
.brand span { display: block; color: var(--muted); font-size: 9px; letter-spacing: 1.6px; margin-top: 3px; }

.workspace-label, .card-eyebrow {
  color: var(--muted); font-size: 10px; font-weight: 700;
  letter-spacing: 1.5px;
}
.workspace-label { padding: 0 11px 13px; }

.side-nav { display: grid; gap: 6px; }
.nav-button {
  position: relative; display: flex; align-items: center; gap: 13px;
  width: 100%; padding: 12px 13px; border: 0; border-radius: 10px;
  background: transparent; color: var(--muted); text-align: left;
  font-size: 13px; font-weight: 600; transition: .2s;
}
.nav-button:hover { background: var(--surface-2); color: var(--text); }
.nav-button.active { background: rgba(139,124,255,.12); color: var(--accent); }
.nav-icon { font-size: 19px; width: 20px; text-align: center; }
.nav-indicator { position: absolute; right: 0; height: 20px; width: 3px; background: var(--accent); border-radius: 5px; }

.sidebar-bottom { margin-top: auto; }
.network-status {
  display: flex; gap: 10px; align-items: center; padding: 13px;
  border: 1px solid var(--border); border-radius: 11px; margin-bottom: 18px;
}
.status-dot { width: 7px; height: 7px; display: inline-block; background: var(--red); border-radius: 50%; flex-shrink: 0; }
.status-dot.online { background: var(--green); box-shadow: 0 0 9px #20bd8a88; }
.network-status strong, .network-status small { display: block; }
.network-status strong { font-size: 11px; }
.network-status small { font-size: 10px; color: var(--muted); margin-top: 4px; }

.profile-mini { display: flex; align-items: center; gap: 10px; border-top: 1px solid var(--border); padding: 18px 3px 0; }
.avatar {
  width: 37px; height: 37px; border-radius: 50%;
  display: grid; place-items: center; flex-shrink: 0;
  background: linear-gradient(140deg,#8c7aff,#4f46b8);
  color: white; font-size: 12px; font-weight: 800;
}
.avatar.large { width: 58px; height: 58px; font-size: 18px; }
.profile-info { min-width: 0; flex: 1; }
.profile-info strong, .profile-info small { display: block; }
.profile-info strong { font-size: 12px; }
.profile-info small { color: var(--muted); font-size: 10px; margin-top: 4px; }
.profile-menu { color: var(--muted); letter-spacing: 2px; }

.main-area { margin-left: 245px; min-height: 100vh; display: flex; flex-direction: column; }
.topbar {
  height: 72px; display: flex; align-items: center; justify-content: space-between;
  padding: 0 38px; border-bottom: 1px solid var(--border);
  background: var(--sidebar);
}
.breadcrumb { display: flex; align-items: center; gap: 12px; color: var(--muted); font-size: 12px; }
.breadcrumb strong { color: var(--text); }
.topbar-actions { display: flex; align-items: center; gap: 17px; }
.icon-button {
  width: 36px; height: 36px; border: 1px solid var(--border);
  background: var(--surface); color: var(--text); border-radius: 10px;
  font-size: 17px;
}
.icon-button:hover { border-color: var(--accent); }
.top-avatar .avatar { width: 33px; height: 33px; }
.mobile-brand { display: none; }

.content { width: 100%; max-width: 1330px; padding: 36px 38px 50px; margin: 0 auto; flex: 1; }
.page-heading { margin-bottom: 30px; }
.page-heading h1 {
  font: 700 clamp(25px,3vw,34px) 'Space Grotesk';
  letter-spacing: -.9px; margin: 10px 0 7px;
}
.page-heading p { color: var(--muted); font-size: 13px; margin: 0; }

.feed-layout { display: grid; grid-template-columns: minmax(0,1fr) 285px; gap: 23px; align-items: start; }
.feed-main { min-width: 0; }
.feed-sidebar { display: grid; gap: 17px; }

.composer-card, .post-card, .side-info-card, .upload-card, .scan-card, .scan-result, .empty-card {
  background: var(--surface); border: 1px solid var(--border);
  border-radius: var(--radius); box-shadow: var(--shadow);
}
.composer-card { padding: 17px; margin-bottom: 22px; }
.composer-top { display: flex; gap: 12px; align-items: center; }
.composer-trigger {
  flex: 1; text-align: left; padding: 13px 15px;
  border: 1px solid var(--border); border-radius: 10px;
  background: var(--surface-2); color: var(--muted); font-size: 12px;
}
.composer-trigger:hover { border-color: var(--accent); }
.composer-bottom { display: flex; justify-content: space-between; align-items: center; margin-top: 14px; padding-top: 13px; border-top: 1px solid var(--border); }
.composer-hint { color: var(--muted); font-size: 10px; }
.composer-form { margin-top: 16px; }
.composer-form textarea, .reply-form input, .side-info-card input, .upload-card input[type="text"] {
  width: 100%; border: 1px solid var(--border); background: var(--surface-2);
  border-radius: 9px; padding: 12px; color: var(--text); outline: none;
}
.composer-form textarea { resize: vertical; min-height: 100px; }
.composer-form textarea:focus, input:focus, select:focus { border-color: var(--accent); }
.composer-fields { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 10px; }
.composer-fields select, .scan-select {
  background: var(--surface-2); color: var(--text);
  border: 1px solid var(--border); border-radius: 8px; padding: 9px 11px; font-size: 11px;
}
.file-label { padding: 9px 12px; border: 1px solid var(--border); border-radius: 8px; color: var(--muted); font-size: 11px; cursor: pointer; }
.file-label input { display: none; }
.file-name { color: var(--muted); display: block; margin-top: 9px; }
.composer-submit { display: flex; justify-content: flex-end; margin-top: 12px; }

.primary-button {
  border: 0; border-radius: 9px; padding: 11px 17px;
  background: var(--accent-strong); color: white; font-size: 11px;
  font-weight: 700; transition: .2s;
}
.primary-button:hover { background: #8877ff; transform: translateY(-1px); }
.primary-button.small { padding: 9px 13px; }
.secondary-button {
  background: var(--surface-2); color: var(--text);
  border: 1px solid var(--border); border-radius: 9px;
  padding: 9px 13px; font-size: 11px; font-weight: 700;
}
.text-button { background: transparent; border: 0; color: var(--accent); font-size: 11px; }
.feed-toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 13px; }
.feed-toolbar strong { font-size: 13px; }

.post-card { padding: 19px; margin-bottom: 15px; }
.post-header { display: flex; align-items: center; gap: 11px; }
.post-author { flex: 1; }
.post-author strong, .post-author small { display: block; }
.post-author strong { font-size: 12px; }
.post-author small { color: var(--muted); font-size: 10px; margin-top: 4px; }
.more-button { background: none; border: 0; color: var(--muted); letter-spacing: 2px; }
.post-tags { display: flex; gap: 7px; margin-top: 16px; }
.pair-tag, .direction-tag { border-radius: 6px; padding: 5px 8px; font-size: 9px; font-weight: 700; }
.pair-tag { background: var(--surface-2); color: var(--text); }
.direction-tag.bullish { background: #20bd8a19; color: var(--green); }
.direction-tag.bearish { background: #ed647819; color: var(--red); }
.direction-tag.neutral { background: #8b7cff18; color: var(--accent); }
.post-content { font-size: 13px; line-height: 1.8; white-space: pre-wrap; margin: 15px 0; }
.post-image { width: 100%; max-height: 390px; object-fit: cover; border-radius: 10px; }
.post-stats { display: flex; justify-content: space-between; color: var(--muted); font-size: 10px; padding: 13px 0; border-bottom: 1px solid var(--border); }
.post-actions { display: flex; gap: 9px; padding-top: 11px; }
.post-actions button { flex: 1; border: 0; background: transparent; color: var(--muted); padding: 8px; font-size: 11px; border-radius: 7px; }
.post-actions button:hover { background: var(--surface-2); color: var(--text); }
.post-actions button.action-selected { color: var(--accent); }
.reply-form { display: flex; gap: 8px; margin-top: 12px; }
.reply-form input { min-width: 0; }

.side-info-card { padding: 18px; }
.side-info-card h3 { font: 600 16px 'Space Grotesk'; margin: 9px 0 16px; }
.side-info-card p { color: var(--muted); font-size: 11px; line-height: 1.8; }
.side-info-card input { font-size: 11px; margin-bottom: 9px; }
.side-info-card > small { display: block; color: var(--muted); font-size: 9px; line-height: 1.6; margin-top: 11px; }
.field-label { display: block; color: var(--muted); font-size: 10px; margin: 13px 0 7px; }
.watch-row { display: flex; align-items: center; gap: 9px; padding: 11px 0; border-bottom: 1px solid var(--border); }
.watch-row strong { flex: 1; font-size: 11px; }
.watch-icon { color: var(--accent); }
.watch-arrow { color: var(--green); }

.empty-card { text-align: center; padding: 45px 20px; color: var(--muted); }
.empty-card h3 { color: var(--text); font: 600 16px 'Space Grotesk'; margin: 12px 0 6px; }
.empty-card p { font-size: 11px; line-height: 1.7; margin: 0; }
.empty-icon { width: 43px; height: 43px; border-radius: 13px; display: grid; place-items: center; margin: auto; background: var(--surface-2); color: var(--accent); font-size: 22px; }

.upload-card { padding: 22px; display: grid; gap: 13px; margin-bottom: 24px; }
.upload-card h3 { font: 600 18px 'Space Grotesk'; margin: 8px 0 5px; }
.upload-card p { color: var(--muted); font-size: 11px; margin: 0; }
.upload-card input[type="file"] { color: var(--muted); font-size: 11px; }
.upload-card input[type="text"] { font-size: 11px; }
.upload-card .primary-button { justify-self: start; }
.reels-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 15px; }
.reel-card { overflow: hidden; background: var(--surface); border: 1px solid var(--border); border-radius: 13px; }
.reel-card video { display: block; width: 100%; aspect-ratio: 9/14; object-fit: cover; background: #050505; }
.reel-placeholder { aspect-ratio: 9/14; display: grid; place-items: center; background: var(--surface-2); font-size: 35px; color: var(--accent); }
.reel-caption { padding: 12px; }
.reel-caption strong { font-size: 11px; }
.reel-caption p { color: var(--muted); font-size: 10px; line-height: 1.6; }

.community-banner {
  background: linear-gradient(120deg,#28234d,#17172b);
  color: white; border-radius: 16px; padding: 28px;
  display: flex; justify-content: space-between; align-items: center; margin-bottom: 28px;
}
.community-banner .card-eyebrow { color: #b5aaff; }
.community-banner h2 { font: 700 27px 'Space Grotesk'; margin: 9px 0; }
.community-banner p { color: #c0bdd9; font-size: 11px; margin: 0; }
.network-symbol { font-size: 70px; color: #a79aff; opacity: .8; }
.section-heading { display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px; }
.section-heading h3 { font: 600 16px 'Space Grotesk'; }
.section-heading span { color: var(--muted); font-size: 10px; }
.members-grid { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 13px; }
.member-card { display: flex; flex-direction: column; align-items: center; gap: 9px; padding: 20px 12px; background: var(--surface); border: 1px solid var(--border); border-radius: 13px; }
.member-card strong { font-size: 12px; }
.member-card small { color: var(--muted); font-size: 10px; }
.member-card button { margin-top: 6px; width: 100%; }

.scan-layout { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; align-items: stretch; }
.scan-card, .scan-result { padding: 23px; }
.scan-card h2 { font: 600 21px 'Space Grotesk'; margin: 11px 0 7px; }
.scan-card > p { color: var(--muted); font-size: 11px; line-height: 1.7; margin-bottom: 24px; }
.scan-select { display: block; width: 100%; padding: 12px; }
.scan-button { width: 100%; margin-top: 17px; }
.disclaimer { display: block; color: var(--muted); font-size: 9px; line-height: 1.6; margin-top: 14px; }
.scan-result h3 { font: 600 17px 'Space Grotesk'; }
.result-placeholder { min-height: 200px; display: grid; place-content: center; text-align: center; color: var(--muted); font-size: 11px; }
.result-placeholder span { color: var(--accent); font-size: 35px; }
.result-json { white-space: pre-wrap; overflow-wrap: anywhere; color: var(--green); background: var(--surface-2); border-radius: 10px; padding: 14px; font-size: 10px; line-height: 1.7; max-height: 400px; overflow: auto; }

.footer { border-top: 1px solid var(--border); padding: 19px 38px; display: flex; justify-content: space-between; color: var(--muted); font-size: 10px; }
.footer-live { display: flex; align-items: center; gap: 7px; }
.toast { position: fixed; right: 25px; bottom: 25px; z-index: 50; padding: 13px 18px; background: var(--surface-2); border: 1px solid var(--border); color: var(--text); border-radius: 10px; box-shadow: var(--shadow); font-size: 11px; max-width: min(400px,90vw); }
.mobile-nav { display: none; }

@media (max-width: 1050px) {
  .feed-layout { grid-template-columns: minmax(0,1fr) 240px; }
  .content { padding: 30px 25px; }
  .reels-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .members-grid { grid-template-columns: repeat(3,minmax(0,1fr)); }
}

@media (max-width: 760px) {
  .sidebar { display: none; }
  .main-area { margin-left: 0; padding-bottom: 70px; }
  .topbar { height: 62px; padding: 0 17px; }
  .mobile-brand { display: flex; align-items: center; gap: 8px; font: 700 15px 'Space Grotesk'; letter-spacing: 1px; }
  .mobile-brand .brand-mark { width: 31px; height: 31px; font-size: 17px; }
  .breadcrumb { display: none; }
  .content { padding: 27px 15px 35px; }
  .page-heading { margin-bottom: 22px; }
  .page-heading h1 { font-size: 27px; }
  .feed-layout { grid-template-columns: 1fr; }
  .feed-sidebar { grid-template-columns: 1fr 1fr; }
  .feed-sidebar > :first-child { grid-column: 1/-1; }
  .footer { padding: 17px; }
  .footer > span:nth-child(2) { display: none; }
  .mobile-nav {
    position: fixed; bottom: 0; left: 0; right: 0; z-index: 20;
    display: flex; justify-content: space-around; align-items: center;
    height: 65px; padding-bottom: env(safe-area-inset-bottom);
    background: var(--sidebar); border-top: 1px solid var(--border);
  }
  .mobile-nav button { flex: 1; height: 100%; border: 0; background: transparent; color: var(--muted); display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 4px; }
  .mobile-nav button span { font-size: 19px; }
  .mobile-nav button small { font-size: 9px; }
  .mobile-nav button.mobile-active { color: var(--accent); }
}

@media (max-width: 520px) {
  .feed-sidebar { grid-template-columns: 1fr; }
  .feed-sidebar > :first-child { grid-column: auto; }
  .scan-layout { grid-template-columns: 1fr; }
  .members-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .reels-grid { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 9px; }
  .post-card { padding: 14px; }
  .composer-card { padding: 13px; }
  .composer-hint { display: none; }
  .composer-bottom { justify-content: flex-end; }
  .community-banner { padding: 20px; }
  .network-symbol { font-size: 45px; }
  .footer { font-size: 9px; }
}
`;

export default App;
