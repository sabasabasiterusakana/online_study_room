"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Signal = { id: number; sender: string; type: "offer" | "answer"; sdp: string };
type VoiceSnapshot = { peers: string[]; signals: Signal[] };

function iceComplete(peer: RTCPeerConnection) {
  if (peer.iceGatheringState === "complete") return Promise.resolve();
  return new Promise<void>((resolve) => {
    const timeout = window.setTimeout(done, 6000);
    function check() { if (peer.iceGatheringState === "complete" || peer.signalingState === "closed") done(); }
    function done() {
      window.clearTimeout(timeout);
      peer.removeEventListener("icegatheringstatechange", check);
      resolve();
    }
    peer.addEventListener("icegatheringstatechange", check);
  });
}

export default function RoomVoice({ roomId }: { roomId: string }) {
  const [active, setActive] = useState(false);
  const [muted, setMuted] = useState(false);
  const [microphone, setMicrophone] = useState<MediaStream | null>(null);
  const [streams, setStreams] = useState<Record<string, MediaStream>>({});
  const [status, setStatus] = useState("");

  useEffect(() => {
    microphone?.getAudioTracks().forEach((track) => { track.enabled = !muted; });
  }, [microphone, muted]);

  useEffect(() => {
    if (!active) return;
    const client = createClient();
    if (!client) return;
    const supabase = client;
    const controller = new AbortController();
    const id = crypto.randomUUID();
    const args = { p_room: roomId, p_session: id };
    const peers = new Map<string, RTCPeerConnection>();
    const failedPeers = new Set<string>();
    let microphoneStream: MediaStream | null = null;
    let lastSignal = 0;
    let timer: number | undefined;
    let joining = false;
    let iceServers: RTCIceServer[];
    const isStopped = () => controller.signal.aborted;

    async function send(peerId: string, peer: RTCPeerConnection, type: Signal["type"]) {
      await iceComplete(peer);
      if (isStopped() || peers.get(peerId) !== peer) return;
      const sdp = peer.localDescription?.sdp;
      if (!sdp || !/a=candidate:[^\r\n]* typ relay\b/.test(sdp)) throw new Error("No relay candidates");
      const { error } = await supabase.rpc("room_voice_send", { ...args, p_peer: peerId, p_type: type, p_sdp: sdp });
      if (error) throw error;
    }

    function disconnect(peerId: string) {
      peers.get(peerId)?.close();
      peers.delete(peerId);
      setStreams((current) => {
        if (!current[peerId]) return current;
        const remaining = { ...current };
        delete remaining[peerId];
        return remaining;
      });
    }

    function createPeer(peerId: string) {
      const peer = new RTCPeerConnection({ iceServers, iceTransportPolicy: "relay" });
      peers.set(peerId, peer);
      if (microphoneStream) for (const track of microphoneStream.getAudioTracks()) peer.addTrack(track, microphoneStream);
      peer.ontrack = ({ track, streams: received }) => {
        if (!isStopped()) setStreams((current) => ({ ...current, [peerId]: received[0] ?? new MediaStream([track]) }));
      };
      peer.onconnectionstatechange = () => {
        if (!isStopped() && peer.connectionState === "failed" && peers.get(peerId) === peer) {
          handleConnectionError(peerId);
        }
      };
      return peer;
    }

    function handleConnectionError(peerId: string) {
      if (isStopped() || !peers.has(peerId)) return;
      failedPeers.add(peerId);
      disconnect(peerId);
      setStatus("一部の音声に接続できませんでした。必要な場合は一度退出して、再参加してください。");
    }

    async function offer(peerId: string) {
      const peer = createPeer(peerId);
      await peer.setLocalDescription(await peer.createOffer());
      await send(peerId, peer, "offer");
    }

    async function handleSignal(signal: Signal) {
      const peer = peers.get(signal.sender) ?? (signal.type === "offer" ? createPeer(signal.sender) : null);
      if (!peer) return;
      await peer.setRemoteDescription({ type: signal.type, sdp: signal.sdp });
      if (signal.type === "offer") {
        await peer.setLocalDescription(await peer.createAnswer());
        await send(signal.sender, peer, "answer");
      }
    }

    async function poll(start: boolean) {
      if (start) joining = true;
      const timeout = window.setTimeout(() => {
        if (isStopped()) return;
        setStatus("音声通話の応答がありません。接続を確認して、もう一度参加してください。");
        setActive(false);
      }, 8000);
      try {
        const { data, error } = await supabase.rpc("room_voice_sync", { ...args, p_start: start, p_after: lastSignal });
        if (error || !data) throw error ?? new Error("Voice unavailable");
        if (isStopped()) { await supabase.rpc("room_voice_leave", { p_session: id }); return; }
        if (start) setStatus("");
        const snapshot = data as VoiceSnapshot;
        const available = new Set(snapshot.peers);
        for (const peer of peers.keys()) if (!available.has(peer)) disconnect(peer);
        for (const peer of failedPeers) if (!available.has(peer)) failedPeers.delete(peer);
        for (const peerId of available) {
          if (id < peerId && !peers.has(peerId) && !failedPeers.has(peerId)) void offer(peerId).catch(() => handleConnectionError(peerId));
        }
        for (const signal of snapshot.signals) {
          lastSignal = signal.id;
          if (available.has(signal.sender) && !failedPeers.has(signal.sender)) void handleSignal(signal).catch(() => handleConnectionError(signal.sender));
        }
        timer = window.setTimeout(() => void poll(false), 2500);
      } catch {
        if (!isStopped()) { setStatus("音声通話を続けられませんでした。接続を確認してください。"); setActive(false); }
      } finally {
        window.clearTimeout(timeout);
      }
    }

    void (async () => {
      try {
        const response = await fetch(`/api/room-voice?room=${encodeURIComponent(roomId)}`, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(response.status === 503 ? "音声通話の中継サーバーが設定されていません。" : "着席してから音声通話に参加してください。");
        }
        iceServers = [await response.json() as RTCIceServer];
        if (isStopped()) return;
        if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") throw new Error("このブラウザーでは音声通話を利用できません。");
        try { microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false }); }
        catch { throw new Error("マイクを使えませんでした。ブラウザーの権限を確認してください。"); }
        if (isStopped()) { microphoneStream.getTracks().forEach((track) => track.stop()); return; }
        setMicrophone(microphoneStream);
        await poll(true);
      } catch (error) {
        if (!isStopped()) { setStatus(error instanceof Error ? error.message : "音声通話に参加できませんでした。"); setActive(false); }
      }
    })();

    return () => {
      controller.abort();
      window.clearTimeout(timer);
      microphoneStream?.getTracks().forEach((track) => track.stop());
      for (const peer of peers.values()) peer.close();
      setStreams({});
      setMicrophone(null);
      if (joining) void Promise.resolve(supabase.rpc("room_voice_leave", { p_session: id })).catch(() => undefined);
    };
  }, [active, roomId]);

  return <section className="room-voice" aria-label="音声通話">
    <button type="button" className="quiet-button" onClick={() => {
      setStatus(active ? "" : "音声通話を準備しています…");
      setMuted(false);
      setActive(!active);
    }}>{active ? "音声通話から退出" : "マイクを使って音声通話に参加"}</button>
    {active && microphone && <button type="button" className="quiet-button" aria-pressed={muted} onClick={() => setMuted(!muted)}>{muted ? "ミュート解除" : "マイクをミュート"}</button>}
    {status && <p role="status">{status}</p>}
    {active && !status && <p role="status">{Object.keys(streams).length ? `音声接続中 · ${Object.keys(streams).length}人` : "同じ部屋で通話に参加する人を待っています。"}</p>}
    {Object.entries(streams).map(([peer, stream]) => <PeerAudio key={peer} stream={stream} />)}
  </section>;
}

function PeerAudio({ stream }: { stream: MediaStream }) {
  return <audio autoPlay controls aria-label="参加者の音声" ref={(element) => { if (element && element.srcObject !== stream) element.srcObject = stream; }} />;
}
