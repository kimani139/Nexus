const API_BASE = "http://localhost:8001";
let lastScanData = null;
const localReplies = {};
const likedPosts = new Set(JSON.parse(localStorage.getItem("nexus_liked_posts") || "[]"));

function saveLikedPosts() {
  localStorage.setItem("nexus_liked_posts", JSON.stringify([...likedPosts]));
}

// DOM Elements
const apiStatusEl = document.getElementById("api-status");
const creditsDisplayEl = document.getElementById("credits-display");
const scanTokenInput = document.getElementById("scan-token");
const pairSelect = document.getElementById("pair-select");
const runScanBtn = document.getElementById("run-scan-btn");
const scanResultsEl = document.getElementById("scan-results");
const consensusTextEl = document.getElementById("consensus-text");
const resultPairEl = document.getElementById("result-pair");
const resultPriceEl = document.getElementById("result-price");
const botsGridEl = document.getElementById("bots-grid");
const threeDayGridEl = document.getElementById("three-day-grid");
const aiSummaryTextEl = document.getElementById("ai-summary-text");
const shareScanBtn = document.getElementById("share-scan-btn");

// Voice Mic Elements
const voiceMicBtn = document.getElementById("voice-mic-btn");
const voiceStatusEl = document.getElementById("voice-status");

// MT5 Elements
const sendMt5Btn = document.getElementById("send-mt5-btn");
const mt5FeedbackEl = document.getElementById("mt5-feedback");

// Community Elements
const communityForm = document.getElementById("community-form");
const communityFeedEl = document.getElementById("community-feed");

// Payment Modal Elements
const paymentModal = document.getElementById("payment-modal");
const buyCreditsBtn = document.getElementById("buy-credits-btn");
const closeModalBtn = document.getElementById("close-modal-btn");
const paymentStatusMsg = document.getElementById("payment-status-msg");

// 1. Voice Command Microphone
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SpeechRecognition && voiceMicBtn) {
  const recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = false;

  voiceMicBtn.addEventListener("click", () => {
    recognition.start();
    voiceMicBtn.classList.add("listening");
    voiceStatusEl.textContent = "Listening...";
  });

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript.toLowerCase();
    voiceStatusEl.textContent = `Heard: "${transcript}"`;

    if (transcript.includes("gold") || transcript.includes("xau")) pairSelect.value = "XAU/USD";
    else if (transcript.includes("euro") || transcript.includes("eur")) pairSelect.value = "EUR/USD";
    else if (transcript.includes("pound") || transcript.includes("gbp")) pairSelect.value = "GBP/USD";
    else if (transcript.includes("yen") || transcript.includes("jpy")) pairSelect.value = "USD/JPY";

    if (transcript.includes("scan") || transcript.includes("analyze")) {
      runScanBtn.click();
    } else if (transcript.includes("buy credit") || transcript.includes("top up")) {
      buyCreditsBtn.click();
    }
  };

  recognition.onend = () => {
    voiceMicBtn.classList.remove("listening");
    setTimeout(() => {
      voiceStatusEl.textContent = "Voice Command";
    }, 3000);
  };
} else if (voiceMicBtn) {
  voiceMicBtn.addEventListener("click", () => {
    alert("Voice Recognition requires Chrome or Edge.");
  });
}

// 2. Check Backend Health
async function checkSystemStatus() {
  try {
    const res = await fetch(`${API_BASE}/api/system/status`);
    if (res.ok) {
      apiStatusEl.textContent = "API: Online (3 Bots)";
      apiStatusEl.className = "status-pill online";
    } else throw new Error();
  } catch {
    apiStatusEl.textContent = "API: Offline";
    apiStatusEl.className = "status-pill offline";
  }
}

// 3. Run Paid 3-Day Scan
runScanBtn.addEventListener("click", async () => {
  const token = scanTokenInput.value.trim();
  const pair = pairSelect.value;

  if (!token) {
    alert("Please enter a valid scan token or buy credits first.");
    return;
  }

  runScanBtn.disabled = true;
  runScanBtn.textContent = "Running 3-Day Scan...";

  try {
    const formattedPair = pair.replace("/", "-");
    const response = await fetch(`${API_BASE}/api/scan/${formattedPair}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Scan-Token": token
      }
    });

    const data = await response.json();
    if (!response.ok) {
      alert(data.detail || "Payment required to run scan.");
      return;
    }

    lastScanData = data;
    renderScanResults(data);
  } catch {
    alert("Could not reach NEXUS scanner server. Ensure FastAPI is running on port 8001.");
  } finally {
    runScanBtn.disabled = false;
    runScanBtn.textContent = "Run Paid Scan (1 Credit)";
  }
});

function generateAiTradeBrief(data) {
  const p = data.current_price;
  const isGold = data.pair.includes("XAU");
  const pipStep = isGold ? 4.5 : 0.0025;

  if (data.consensus.includes("BUY")) {
    const sl = (p - pipStep).toFixed(isGold ? 2 : 5);
    const tp = (p + pipStep * 2).toFixed(isGold ? 2 : 5);
    return `AI Confluence detected bullish alignment on ${data.pair}. Suggested Market Buy near ${p}, Protective Stop Loss at ${sl}, and 3-Day Take Profit target at ${tp}.`;
  } else if (data.consensus.includes("SELL")) {
    const sl = (p + pipStep).toFixed(isGold ? 2 : 5);
    const tp = (p - pipStep * 2).toFixed(isGold ? 2 : 5);
    return `AI Confluence detected bearish pressure on ${data.pair}. Suggested Market Sell near ${p}, Protective Stop Loss at ${sl}, and 3-Day Take Profit target at ${tp}.`;
  }
  return `AI Risk Filter advises patience on ${data.pair} (${p}). The 3 bots are split—wait for a clean breakout before risking capital.`;
}

function renderScanResults(data) {
  scanResultsEl.classList.remove("hidden");
  creditsDisplayEl.textContent = `Credits: ${data.scans_remaining}`;
  resultPairEl.textContent = data.pair;
  resultPriceEl.textContent = data.current_price;
  consensusTextEl.textContent = data.consensus;
  mt5FeedbackEl.textContent = "";

  if (data.consensus.includes("BUY")) consensusTextEl.style.color = "#10b981";
  else if (data.consensus.includes("SELL")) consensusTextEl.style.color = "#ef4444";
  else consensusTextEl.style.color = "#f59e0b";

  // Render 3 Bot Cards
  botsGridEl.innerHTML = "";
  data.bots.forEach((bot) => {
    const metaDetails = Object.entries(bot)
      .filter(([key]) => key !== "bot" && key !== "signal")
      .map(([k, v]) => `${k.toUpperCase()}: ${v}`)
      .join(" | ");

    const card = document.createElement("div");
    card.className = "bot-card";
    card.innerHTML = `
      <h4>${bot.bot}</h4>
      <span class="signal-tag sig-${bot.signal}">${bot.signal}</span>
      <div class="bot-meta">${metaDetails}</div>
    `;
    botsGridEl.appendChild(card);
  });

  // Render Full 3-Day Market Scan Cards
  if (threeDayGridEl && data.three_day_forecast) {
    threeDayGridEl.innerHTML = "";
    data.three_day_forecast.forEach((dayItem) => {
      const dCard = document.createElement("div");
      dCard.className = "day-card";
      dCard.innerHTML = `
        <div class="day-title">${dayItem.day}</div>
        <span class="signal-tag sig-${dayItem.signal}">${dayItem.bias}</span>
        <div class="day-levels">${dayItem.key_level}</div>
        <span class="day-conf">Confidence: ${dayItem.confidence}</span>
      `;
      threeDayGridEl.appendChild(dCard);
    });
  }

  // Render AI Brief
  aiSummaryTextEl.textContent = generateAiTradeBrief(data);
}

// 4. MetaTrader 5 (MT5) Execution Trigger
sendMt5Btn.addEventListener("click", async () => {
  if (!lastScanData) return;
  const accountId = document.getElementById("mt5-account-id").value.trim();
  const lotSize = parseFloat(document.getElementById("mt5-lot-size").value || "0.10");

  if (!accountId) {
    mt5FeedbackEl.textContent = "⚠️ Enter your MT5 Account ID above first.";
    return;
  }

  if (lastScanData.consensus.includes("WAIT")) {
    mt5FeedbackEl.textContent = "⚠️ MT5 Safety Lock: Consensus is WAIT. No order queued.";
    return;
  }

  try {
    await fetch(`${API_BASE}/api/mt5/queue`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Scan-Token": scanTokenInput.value.trim()
      },
      body: JSON.stringify({
        account_id: accountId,
        pair: lastScanData.pair,
        direction: lastScanData.consensus,
        lot_size: lotSize,
        entry_price: lastScanData.current_price
      })
    });
    mt5FeedbackEl.textContent = `✅ Signal queued for MT5 Account #${accountId}: ${lastScanData.consensus} ${lastScanData.pair} (${lotSize} lots) @ ${lastScanData.current_price}.`;
  } catch {
    mt5FeedbackEl.textContent = "⚠️ Failed to reach MT5 queue endpoint.";
  }
});

// 5. One-Click Share Verified Scan to Community Hub
shareScanBtn.addEventListener("click", () => {
  if (!lastScanData) return;
  document.getElementById("post-pair").value = lastScanData.pair;
  document.getElementById("post-direction").value = lastScanData.consensus.includes("SELL") ? "SELL" : "BUY";
  document.getElementById("verified-consensus-input").value = lastScanData.consensus;
  document.getElementById("post-comment").value = aiSummaryTextEl.textContent;
  document.getElementById("post-username").focus();
});

// 6. Community Hub: Posts, Likes & Replies
async function loadCommunityFeed() {
  try {
    const res = await fetch(`${API_BASE}/api/community/posts`);
    const data = await res.json();
    renderPosts(data.posts || []);
  } catch {
    communityFeedEl.innerHTML = `<div class="empty-state">Start backend server to view live community posts.</div>`;
  }
}

function renderPosts(posts) {
  if (posts.length === 0) {
    communityFeedEl.innerHTML = `<div class="empty-state">No posts yet. Share your first trade setup above!</div>`;
    return;
  }

  communityFeedEl.innerHTML = "";
  posts.forEach((post) => {
    const isLiked = likedPosts.has(post.id);
    const likeCount = post.likes ?? post.upvotes ?? 0;

    const verifiedTag = post.verified_bot_consensus
      ? `<span class="verified-badge">Verified Scan: ${post.verified_bot_consensus}</span>`
      : "";

    const replies = post.replies || localReplies[post.id] || [];
    const repliesHtml = replies
      .map((r) => `<div class="reply-item"><strong>${escapeHtml(r.user)}:</strong> ${escapeHtml(r.text)}</div>`)
      .join("");

    const card = document.createElement("div");
    card.className = "post-card";
    card.innerHTML = `
      <div class="post-top">
        <div>
          <span class="post-user">${escapeHtml(post.username)}</span>
          ${verifiedTag}
        </div>
        <span class="signal-tag sig-${post.direction}">${post.pair} ${post.direction}</span>
      </div>
      <p class="post-body">${escapeHtml(post.comment)}</p>
      <div class="post-actions">
        <span>${new Date(post.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
        <div class="action-btns">
          <button class="like-btn ${isLiked ? "liked" : ""}" onclick="toggleLikePost('${post.id}')">
            ${isLiked ? "❤️" : "🤍"} Like (${likeCount})
          </button>
          <button class="reply-toggle-btn" onclick="toggleReplyBox('${post.id}')">
            💬 Reply (${replies.length})
          </button>
        </div>
      </div>
      <div id="replies-${post.id}" class="replies-box">
        ${repliesHtml}
        <div class="reply-form hidden" id="reply-form-${post.id}">
          <input type="text" id="reply-input-${post.id}" placeholder="Write a reply..." />
          <button class="btn-primary" onclick="submitReply('${post.id}')">Send</button>
        </div>
      </div>
    `;
    communityFeedEl.appendChild(card);
  });
}

window.toggleReplyBox = function (postId) {
  const form = document.getElementById(`reply-form-${postId}`);
  if (form) form.classList.toggle("hidden");
};

window.submitReply = async function (postId) {
  const input = document.getElementById(`reply-input-${postId}`);
  const text = input.value.trim();
  const user = document.getElementById("post-username").value.trim() || "Trader";
  if (!text) return;

  try {
    await fetch(`${API_BASE}/api/community/posts/${postId}/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: user, text })
    });
  } catch {
    if (!localReplies[postId]) localReplies[postId] = [];
    localReplies[postId].push({ user, text });
  }
  loadCommunityFeed();
};

communityForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = document.getElementById("post-username").value.trim();
  const pair = document.getElementById("post-pair").value;
  const direction = document.getElementById("post-direction").value;
  const comment = document.getElementById("post-comment").value.trim();
  const verified = document.getElementById("verified-consensus-input").value || null;

  const scamPattern = /(http|www\.|t\.me|wa\.me|whatsapp|telegram|\+\d{7,})/i;
  if (scamPattern.test(comment)) {
    alert("External links, Telegram handles, and phone numbers are blocked.");
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/api/community/posts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username,
        pair,
        direction,
        comment,
        verified_bot_consensus: verified
      })
    });

    if (res.ok) {
      document.getElementById("post-comment").value = "";
      document.getElementById("verified-consensus-input").value = "";
      loadCommunityFeed();
    }
  } catch {
    alert("Backend offline. Start FastAPI server to post.");
  }
});

window.toggleLikePost = async function (postId) {
  const alreadyLiked = likedPosts.has(postId);
  const action = alreadyLiked ? "unlike" : "like";

  if (alreadyLiked) likedPosts.delete(postId);
  else likedPosts.add(postId);
  saveLikedPosts();

  try {
    await fetch(`${API_BASE}/api/community/posts/${postId}/like?action=${action}`, {
      method: "POST"
    });
  } catch (err) {
    console.error("Failed to sync like:", err);
  }

  loadCommunityFeed();
};

// 7. Payment Modal Logic
buyCreditsBtn.addEventListener("click", () => {
  paymentStatusMsg.textContent = "";
  paymentModal.classList.remove("hidden");
});

closeModalBtn.addEventListener("click", () => {
  paymentModal.classList.add("hidden");
});

document.querySelectorAll(".pkg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const credits = btn.dataset.credits;
    const price = btn.dataset.price;
    paymentStatusMsg.textContent = `Ready to connect M-Pesa / IntaSend checkout for ${credits} credits (${price}). Use trial token NEXUS-TRIAL-123 to test right now!`;
  });
});

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

// Initialize
checkSystemStatus();
loadCommunityFeed();
