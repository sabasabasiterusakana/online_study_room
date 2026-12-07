"use client";

import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { createSerialTaskQueue } from "@/lib/serial-task-queue";
import { sanitizePresence, type RoomPresence } from "@/lib/supabase/presence";
import type { AvatarAppearance } from "@manabi/study-core";

export function useRoomPresence({ roomId, roomVisibility, subject, topic, seat, studying, elapsedSeconds, todayStudyMinutes, petLevel, avatarCosmetic, petCosmetic, avatarAppearance, nickname, sharePresence, shareStudyDetails, enabled, onSeatRejected }: {
  roomId: string;
  roomVisibility: "public" | "invite";
  subject: string;
  topic: string;
  seat: string;
  studying: boolean;
  elapsedSeconds: number;
  todayStudyMinutes: number;
  petLevel: number;
  avatarCosmetic: string | null;
  petCosmetic: string | null;
  avatarAppearance: AvatarAppearance;
  nickname: string;
  sharePresence: boolean;
  shareStudyDetails: boolean;
  enabled: boolean;
  onSeatRejected: (seat: string | null) => void;
}) {
  const [members, setMembers] = useState<RoomPresence[]>([]);
  const [busySeats, setBusySeats] = useState<string[]>([]);
  const [ownUserId, setOwnUserId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const channelRef = useRef<RealtimeChannel | null>(null);
  const heartbeatRef = useRef<number | null>(null);
  const subscribedRef = useRef(false);
  const identityRef = useRef<{ id: string } | null>(null);
  const lastSeatRef = useRef("");
  const mutationQueue = useRef(createSerialTaskQueue()).current;
  const connectionVersion = useRef(0);
  const presenceRevision = useRef(0);
  const connectRef = useRef<(() => Promise<void>) | null>(null);
  const refreshRef = useRef<(() => Promise<void>) | null>(null);
  const onSeatRejectedRef = useRef(onSeatRejected);
  onSeatRejectedRef.current = onSeatRejected;
  const payload = { subject, topic, seat, studying, elapsedMinutes: Math.floor(elapsedSeconds / 60), sharePresence };
  const payloadRef = useRef(payload);
  payloadRef.current = payload;

  const signalRefresh = (channel: RealtimeChannel) => channel.track({ revision: ++presenceRevision.current });

  const moveSeat = (supabase: SupabaseClient, channel: RealtimeChannel, initializePresence = false) => {
    const version = connectionVersion.current;
    return mutationQueue(async () => {
      if (version !== connectionVersion.current || channelRef.current !== channel) return false;
      const next = payloadRef.current;
      if (!next.sharePresence) return false;
      if (!initializePresence && next.seat === lastSeatRef.current) return false;
      try {
        const { error: joinError } = next.seat === lastSeatRef.current
          ? { error: null }
          : await reserveSeat(supabase, roomId, roomVisibility, next.seat);
        if (version !== connectionVersion.current || channelRef.current !== channel) return false;
        if (joinError) {
          setError(joinError.message.includes("Room membership required")
            ? "招待ルームへの参加状態が切れました。部屋一覧から招待コードを入力し直してください。"
            : isOccupiedSeatError(joinError.message)
              ? "その席は埋まりました。別の席を選んでください。"
              : "自習室へ参加できませんでした。設定を確認してください。");
          if (payloadRef.current.seat === next.seat) onSeatRejectedRef.current(lastSeatRef.current || null);
          return false;
        }
        lastSeatRef.current = next.seat;
        if (initializePresence) {
          if (!await syncPresenceRow(supabase, payloadRef.current, roomId)) throw new Error("presence update failed");
          if (version !== connectionVersion.current || channelRef.current !== channel) return false;
        }
        setError("");
        // Seat RPCs already save the seat and renew membership. Presence only invalidates the readers' snapshots.
        void signalRefresh(channel).then((status) => {
          if (status !== "ok") throw new Error("presence notification failed");
        }).catch(() => {
          if (version === connectionVersion.current && channelRef.current === channel) {
            setError("参加者への更新通知を送れませんでした。通信状態を確認してください。");
          }
        });
        return true;
      } catch {
        if (version !== connectionVersion.current || channelRef.current !== channel) return false;
        setError("席を更新できませんでした。通信状態を確認して、もう一度お試しください。");
        if (payloadRef.current.seat === next.seat) onSeatRejectedRef.current(lastSeatRef.current || null);
        return false;
      }
    });
  };

  useEffect(() => {
    setMembers([]);
    setBusySeats([]);
    setOwnUserId(null);
    setError("");
    if (!enabled) return;
    const supabase = createClient();
    if (!supabase) return;
    let disposed = false;
    const version = ++connectionVersion.current;
    lastSeatRef.current = "";
    let channel: RealtimeChannel | null = null;
    let renewPresence: (() => Promise<void>) | null = null;
    let reconnectTimer: number | undefined;
    let retriedChannel = false;

    let connecting = false;
    async function connect() {
      if (connecting || disposed || channel) return;
      connecting = true;
      const requestedSeat = payloadRef.current.seat;
      try {
        const { data: { user }, error: authError } = await supabase!.auth.getUser();
        if (authError) throw authError;
        if (!user || disposed) return;
        const { data: occupiedSeats, error: occupiedSeatsError } = roomVisibility === "public"
          ? await supabase!.rpc("get_public_room_seats", { target_room_id: roomId })
          : await supabase!.rpc("get_room_seats", { target_room_id: roomId });
        if (!occupiedSeatsError && !disposed) setBusySeats(((occupiedSeats ?? []) as Array<{ seat_id: string }>).map((row) => row.seat_id));
        const { error: joinError } = await mutationQueue(async () => {
          if (disposed) return { error: null };
          const result = await reserveSeat(supabase!, roomId, roomVisibility, requestedSeat);
          if (disposed && !result.error) await supabase!.rpc("leave_room", { target_room_id: roomId });
          return result;
        });
        if (disposed) return;
        if (joinError) {
          setError(joinError.message.includes("Room access suspended")
            ? "共有ルームの利用は一時停止中です。"
            : isOccupiedSeatError(joinError.message)
            ? "その席は埋まりました。別の席を選んでください。"
            : joinError.message.includes("full")
              ? "自習室は満席です。時間をおいてお試しください。"
              : joinError.message.includes("Room membership required")
                ? "招待ルームへの参加状態が切れました。部屋一覧から招待コードを入力し直してください。"
                : "自習室へ参加できませんでした。公開設定と通信状態を確認してください。");
          if (!identityRef.current) onSeatRejectedRef.current(null);
          return;
        }
        const identity = { id: user.id };
        identityRef.current = identity;
        lastSeatRef.current = requestedSeat;
        setOwnUserId(user.id);
        setError("");
        channel = supabase!.channel(`room:${roomId}`, { config: { private: true, presence: { key: crypto.randomUUID() } } });
        const roomChannel = channel;
        let requestedRefresh = 0;
        let appliedRefresh = 0;
        const refresh = async () => {
          const request = ++requestedRefresh;
          await refreshRoomPresence(
            supabase!, roomId, roomVisibility,
            () => disposed || channel !== roomChannel || request < appliedRefresh,
            setMembers, setBusySeats, setError,
            () => { appliedRefresh = request; },
          );
        };
        refreshRef.current = refresh;
        let renewing = false;
        const renew = async () => {
          if (disposed || renewing) return;
          renewing = true;
          try {
            const updated = await mutationQueue(async () => {
              if (disposed) return false;
              const payload = payloadRef.current;
              if (await syncPresenceRow(supabase!, payload, roomId)) return true;
              if (roomVisibility !== "public") return false;
              const { error } = await reserveSeat(supabase!, roomId, roomVisibility, lastSeatRef.current);
              return !error && await syncPresenceRow(supabase!, payload, roomId);
            });
            if (disposed || channel !== roomChannel) return;
            if (!updated) {
              setError("在室を再開できませんでした。席が埋まっている場合は空席を選び直してください。");
              return;
            }
            setError("");
            void signalRefresh(roomChannel).catch(() => undefined);
            await refresh();
          } finally { renewing = false; }
        };
        renewPresence = renew;
        channel.on("presence", { event: "sync" }, () => {
          void refresh();
        });
        channel.subscribe((status) => {
          if (disposed) return;
          if (status === "SUBSCRIBED" && channel) {
            retriedChannel = false;
            channelRef.current = channel;
            subscribedRef.current = true;
            void moveSeat(supabase!, channel, true);
            void refresh();
            if (heartbeatRef.current === null) {
              heartbeatRef.current = window.setInterval(() => { void renew().catch(() => undefined); }, 60_000);
            }
          }
          if (!disposed && channel && (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED")) {
            setError("リアルタイム接続が切れました。席を選び直すか、再読み込みしてください。");
            subscribedRef.current = false;
            channelRef.current = null;
            refreshRef.current = null;
            setOwnUserId(null);
            setMembers([]);
            setBusySeats([]);
            renewPresence = null;
            if (heartbeatRef.current !== null) window.clearInterval(heartbeatRef.current);
            heartbeatRef.current = null;
            const failedChannel = channel;
            channel = null;
            if (failedChannel) void supabase!.removeChannel(failedChannel);
            if (!retriedChannel && !document.hidden) {
              retriedChannel = true;
              reconnectTimer = window.setTimeout(() => { void connect(); }, 2_000);
            }
          }
        });
      } catch {
        if (!disposed) {
          setError("自習室へ接続できませんでした。通信状態を確認してください。");
          onSeatRejectedRef.current(null);
        }
      } finally {
        connecting = false;
        if (!disposed && !subscribedRef.current && payloadRef.current.seat !== requestedSeat) void connect();
      }
    }

    connectRef.current = connect;
    function resumePresence() {
      if (document.hidden) return;
      if (subscribedRef.current) void renewPresence?.().catch(() => undefined);
      else void connect();
    }
    document.addEventListener("visibilitychange", resumePresence);
    window.addEventListener("online", resumePresence);
    void connect();
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", resumePresence);
      window.removeEventListener("online", resumePresence);
      window.clearTimeout(reconnectTimer);
      if (connectionVersion.current === version) connectionVersion.current++;
      if (connectRef.current === connect) connectRef.current = null;
      subscribedRef.current = false;
      channelRef.current = null;
      refreshRef.current = null;
      renewPresence = null;
      if (heartbeatRef.current !== null) window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
      const identity = identityRef.current;
      if (identity) void mutationQueue(async () => { await supabase.rpc("leave_room", { target_room_id: roomId }); }).catch(() => undefined);
      identityRef.current = null;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [enabled, roomId, roomVisibility]);

  useEffect(() => {
    const refresh = () => { void refreshRef.current?.(); };
    window.addEventListener("room-presence-refresh", refresh);
    return () => window.removeEventListener("room-presence-refresh", refresh);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    const channel = channelRef.current;
    const identity = identityRef.current;
    if (!enabled || !supabase) return;
    if (!channel || !identity || !subscribedRef.current) {
      void connectRef.current?.();
      return;
    }
    void moveSeat(supabase, channel);
  }, [enabled, seat, roomId, roomVisibility]);

  useEffect(() => {
    const supabase = createClient();
    const channel = channelRef.current;
    const identity = identityRef.current;
    if (!enabled || !supabase || !channel || !identity || !subscribedRef.current) return;
    const version = connectionVersion.current;
    void (async () => {
      const updated = await syncPresenceRow(supabase, payloadRef.current, roomId);
      if (version !== connectionVersion.current || channelRef.current !== channel) return;
      if (!updated) {
        setError("在室状態を更新できませんでした。データベースの更新と通信状態を確認してください。");
        return;
      }
      try {
        const status = await signalRefresh(channel);
        if (status !== "ok") throw new Error("Presence notification failed");
        if (version !== connectionVersion.current || channelRef.current !== channel) return;
        setError("");
      } catch { if (version === connectionVersion.current) setError("参加者への更新通知を送れませんでした。通信状態を確認してください。"); }
    })();
  }, [enabled, roomId, subject, topic, studying, Math.floor(elapsedSeconds / 60), todayStudyMinutes, petLevel, avatarCosmetic, petCosmetic, avatarAppearance, nickname, sharePresence, shareStudyDetails]);

  return { members, busySeats, ownUserId, error };
}

function reserveSeat(supabase: SupabaseClient, roomId: string, roomVisibility: "public" | "invite", seat: string) {
  return supabase.rpc(roomVisibility === "public" ? "join_public_room" : "move_room_seat", {
    target_room_id: roomId,
    requested_seat: seat,
  });
}

function isOccupiedSeatError(message: string) {
  return message.includes("duplicate") || message.includes("Seat is occupied");
}

async function syncPresenceRow(
  supabase: SupabaseClient,
  payload: { subject: string; topic: string; studying: boolean; elapsedMinutes: number },
  roomId: string,
) {
  try {
  const { error } = await supabase.rpc("update_room_presence", {
    target_room_id: roomId,
    requested_subject: payload.subject,
    requested_topic: payload.topic.slice(0, 32),
    requested_is_studying: payload.studying,
    elapsed_minutes: Math.min(999_999, Math.max(0, payload.elapsedMinutes)),
  });
  if (error) console.error("Room presence update failed", error.message);
  return !error;
  } catch {
    return false;
  }
}

async function refreshRoomPresence(
  supabase: SupabaseClient,
  roomId: string,
  roomVisibility: "public" | "invite",
  isStale: () => boolean,
  setMembers: (members: RoomPresence[]) => void,
  setBusySeats: (seats: string[]) => void,
  setError: Dispatch<SetStateAction<string>>,
  markApplied: () => void,
) {
  try {
    const [{ data, error }, { data: seatsData, error: seatsError }] = await Promise.all([
      readRoomRoster(supabase, roomId),
      supabase.rpc(roomVisibility === "public" ? "get_public_room_seats" : "get_room_seats", { target_room_id: roomId }),
    ]);
    if (isStale()) return;
    if (error) {
      if (error.code === "42501") {
        markApplied();
        setMembers([]);
        setBusySeats([]);
      }
      throw error;
    }
    const currentMembers = ((data ?? []) as unknown[])
      .map(sanitizePresence)
      .filter((member): member is RoomPresence => member !== null);
    markApplied();
    setMembers(currentMembers);
    if (!seatsError) setBusySeats(((seatsData ?? []) as Array<{ seat_id: string }>).map((row) => row.seat_id));
    setError((current) => current === "参加者の状態を読み込めませんでした。通信状態を確認してください。" ? "" : current);
  } catch {
    if (!isStale()) setError((current) => current || "参加者の状態を読み込めませんでした。通信状態を確認してください。");
  }
}

async function readRoomRoster(supabase: SupabaseClient, roomId: string) {
  const args = { target_room_id: roomId };
  const roster = await supabase.rpc("get_room_roster", args);
  if (roster.error?.code === "PGRST202" || roster.error?.code === "42883") return supabase.rpc("get_room_presence", args);
  return roster;
}
