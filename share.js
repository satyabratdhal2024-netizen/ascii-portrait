"use strict";
/* Share only a chosen frame. The key goes in the URL fragment, never in the request. */
window.imageSharing = ({ source, canvas, pause, resume }) => {
  const $ = id => document.getElementById(id);
  const dialog = $("sharing");
  const host = "https://ascii-portrait-dhal.inquisitivesmile4.chatgpt.site";
  const storage = "portrait-links-v1";
  const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  const random = n => crypto.getRandomValues(new Uint8Array(n));
  let choice, current, format, busy = false, saved = [];
  try {
    const records = JSON.parse(localStorage.getItem(storage));
    if (Array.isArray(records)) saved = records.filter(r => r && r.expires > Date.now() &&
      /^[0-9a-z]+-[\w-]{22}$/.test(r.id) && /^[\w-]{43}$/.test(r.key) && /^[\w-]{43}$/.test(r.owner));
  } catch { /* Sharing still works without persistent local storage. */ }
  const hasLinks = () => saved.some(r => r.expires > Date.now());
  function persist() {
    saved = saved.filter(r => r.expires > Date.now());
    try { localStorage.setItem(storage, JSON.stringify(saved)); return true; }
    catch { return false; }
  }
  function status(text) {
    $("status").textContent = text;
    $("status").hidden = !text;
  }
  function lock(value) {
    busy = value;
    for (const button of dialog.querySelectorAll("button")) button.disabled = value;
  }
  function panel(id, title) {
    $("shareTitle").textContent = title;
    for (const name of ["compose", "shared", "links"]) $(name).hidden = id !== name;
    $("manage").hidden = id === "links" || !hasLinks();
    status("");
  }
  function choose(original) {
    choice = original ? source : canvas;
    $("photoChoice").setAttribute("aria-pressed", original);
    $("artChoice").setAttribute("aria-pressed", !original);
    const p = $("preview");
    const scale = Math.min(1, 720 / Math.max(choice.width, choice.height));
    p.width = Math.max(1, Math.round(choice.width * scale));
    p.height = Math.max(1, Math.round(choice.height * scale));
    p.getContext("2d").drawImage(choice, 0, 0, p.width, p.height);
  }
  function start(mode) {
    pause();
    format = mode === "ascii" ? "ASCII" : "Diagram";
    $("choices").hidden = mode === "original";
    $("artChoice").textContent = format + " image";
    choose(true);
    panel("compose", "Share an image");
    dialog.showModal();
  }
  async function send(path, token, body) {
    const res = await fetch(host + "/api/" + path, {
      method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/octet-stream", "X-Share-Token": token },
      body, signal: AbortSignal.timeout(30000)
    });
    if (res.status === 429) throw new Error("The sharing limit has been reached. Try again later.");
    if (!res.ok) throw new Error("Couldn’t complete that request. Please try again.");
    return res.json();
  }
  const date = r => new Date(r.expires).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  function showLink(record) {
    current = record;
    panel("shared", "Your image link");
    $("sharedNote").textContent = record.kind + " · Anyone with this link can view and save the image until " + date(record) + ".";
    $("link").value = $("view").href = host + "/v#" + record.id + "." + record.key;
  }
  async function create() {
    if (busy) return;
    lock(true);
    status("Creating your link…");
    try {
      // Re-encoding strips camera metadata, including location and filename.
      const blob = await new Promise(resolve => choice.toBlob(resolve, "image/webp", 0.94));
      if (!blob || !["image/webp","image/png"].includes(blob.type) || blob.size > 3000000)
        throw new Error("This image is too large to share. Try a smaller image or lower Detail.");
      const secret = random(32), iv = random(12), owner = encode(random(32));
      const key = await crypto.subtle.importKey("raw", secret, "AES-GCM", false, ["encrypt"]);
      const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, await blob.arrayBuffer());
      const payload = new Blob([iv, encrypted], { type: "application/octet-stream" });
      const { id } = await send("reserve", owner);
      const { expires } = await send("save/" + id, owner, payload);
      const record = { id, expires, owner, key: encode(secret), kind: choice === source ? "Original photo" : format };
      saved.unshift(record);
      const stored = persist();
      showLink(record);
      if (!stored) status("Copy the link now. This browser can’t keep your link history after you close this page.");
    } catch (err) {
      status(err.name === "Error" ? err.message : "Sharing needs an internet connection and a secure browser. Try the hosted app.");
    } finally { lock(false); }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText($("link").value);
      status("Link copied. Paste it into a message.");
    } catch {
      $("link").select();
      status("Use your device’s Copy command to copy the selected link.");
    }
  }
  function list() {
    panel("links", "My links");
    const records = $("records");
    records.replaceChildren();
    for (const record of saved.filter(r => r.expires > Date.now())) {
      const row = document.createElement("div");
      row.className = "record";
      const label = document.createElement("div");
      label.textContent = record.kind;
      const small = document.createElement("small");
      small.textContent = "Expires " + date(record);
      label.append(small);
      const button = document.createElement("button");
      button.textContent = "View link";
      button.onclick = () => showLink(record);
      row.append(label, button);
      records.append(row);
    }
    if (!records.childElementCount) records.textContent = "You have no active links here.";
    if (!dialog.open) dialog.showModal();
  }
  async function revoke() {
    if (busy || !confirm("Revoke this link for everyone? This cannot be undone.")) return;
    lock(true);
    status("Revoking…");
    try {
      await send("remove/" + current.id, current.owner);
      saved = saved.filter(r => r.id !== current.id);
      persist();
      list();
      status("Link revoked.");
    } catch { status("Couldn’t revoke this link. Check your connection and try again."); }
    finally { lock(false); }
  }
  $("photoChoice").onclick = () => choose(true);
  $("artChoice").onclick = () => choose(false);
  $("createLink").onclick = create;
  $("link").onclick = e => e.target.select();
  $("copyLink").onclick = copy;
  $("revoke").onclick = revoke;
  $("manage").onclick = $("history").onclick = list;
  $("closeShare").onclick = () => dialog.close();
  dialog.oncancel = e => { if (busy) e.preventDefault(); };
  dialog.onclose = () => {
    $("preview").width = 0;
    $("link").value = "";
    $("view").removeAttribute("href");
    current = choice = null;
    resume();
  };
  return { start, hasLinks };
};
