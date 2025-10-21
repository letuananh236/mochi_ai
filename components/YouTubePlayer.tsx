import React, { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

type Props = {
  query: string;
  autoplay?: boolean;
  startMuted?: boolean;
  showControls?: boolean;
  isExternallyPaused?: boolean;
  onClose?: () => void;
  onReady?: () => void;
  onError?: (e: unknown) => void;
};

const YouTubePlayer: React.FC<Props> = ({
  query,
  autoplay = true,
  startMuted = true,
  showControls = true,
  isExternallyPaused = false,
  onClose,
  onReady,
  onError,
}) => {
  const containerId = useRef(`yt-player-${Math.random().toString(36).slice(2)}`);
  const playerRef = useRef<any>(null);
  const [isReady, setIsReady] = useState(false);
  const [isMuted, setIsMuted] = useState(startMuted);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const loadApi = () =>
      new Promise<void>((resolve, reject) => {
        if (window.YT && window.YT.Player) {
          resolve();
          return;
        }
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        tag.onerror = () => reject(new Error("Không thể tải tập lệnh API YouTube."));
        document.body.appendChild(tag);
        (window as any).onYouTubeIframeAPIReady = () => resolve();
      });

    (async () => {
      try {
        await loadApi();
        if (!mounted) return;

        playerRef.current = new window.YT.Player(containerId.current, {
          height: "360",
          width: "640",
          playerVars: {
            autoplay: autoplay ? 1 : 0,
            controls: 1,
            modestbranding: 1,
            rel: 0,
            fs: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (e: any) => {
              setIsReady(true);
              setError(null);
              try {
                const player = e.target;
                if (startMuted) player.mute();
                setIsMuted(startMuted);
                
                // Tải playlist trực tiếp tại đây để tránh các điều kiện tranh chấp với state của React.
                if (query) {
                    player.loadPlaylist({
                        listType: "search",
                        list: query,
                    });
                }
              } catch (err) {
                console.error("Lỗi trong trình xử lý onReady:", err);
                setError("Đã xảy ra lỗi khi chuẩn bị trình phát.");
                onError?.(err);
              }
              onReady?.();
            },
            onStateChange: (e: any) => {
              if (e.data === 1) { // Playing
                setIsPlaying(true);
                setError(null);
              } else {
                setIsPlaying(false);
              }
            },
            onError: (e: any) => {
                console.error("Lỗi YouTube Player:", e.data);
                const errorMessages: { [key: number]: string } = {
                    2: "Yêu cầu chứa giá trị tham số không hợp lệ. Thử một bài hát khác xem.",
                    5: "Đã xảy ra lỗi với trình phát HTML5.",
                    100: "Không tìm thấy video được yêu cầu.",
                    101: "Chủ sở hữu video không cho phép phát video này trong trình phát nhúng.",
                    150: "Chủ sở hữu video không cho phép phát video này trong trình phát nhúng."
                };
                setError(errorMessages[e.data] || "Đã xảy ra lỗi không xác định. Vui lòng thử lại.");
                onError?.(e);
            },
          },
        });
      } catch (err) {
        setError("Không thể tải trình phát YouTube. Vui lòng kiểm tra kết nối mạng.");
        onError?.(err);
      }
    })();

    return () => {
      mounted = false;
      try {
        playerRef.current?.destroy?.();
      } catch (_) {}
    };
  }, []); // Effect này chỉ chạy một lần khi component được mount, điều này đúng vì prop `key` trong App.tsx xử lý việc mount lại.

  // Effect này vẫn giữ nguyên để xử lý việc tạm dừng/phát từ các điều khiển bên ngoài (khi Mochi lắng nghe).
  useEffect(() => {
    if (!isReady || !playerRef.current) return;
    try {
        if (isExternallyPaused) {
            playerRef.current.pauseVideo();
        } else {
            playerRef.current.playVideo();
        }
    } catch(e) {
        console.warn("Lỗi khi điều khiển phát/tạm dừng video:", e);
    }
  }, [isExternallyPaused, isReady]);

  const play = () => playerRef.current?.playVideo?.();
  const pause = () => playerRef.current?.pauseVideo?.();
  const next = () => playerRef.current?.nextVideo?.();
  const prev = () => playerRef.current?.previousVideo?.();
  const toggleMute = () => {
    if (!playerRef.current) return;
    if (playerRef.current.isMuted()) {
      playerRef.current.unMute();
      setIsMuted(false);
    } else {
      playerRef.current.mute();
      setIsMuted(true);
    }
  };

  return (
    <div className="w-full flex flex-col items-center gap-3 animate-fade-in">
        <style>{`
            @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
            .animate-fade-in { animation: fadeIn 0.5s ease-out forwards; }
        `}</style>
      <div className="w-full max-w-3xl aspect-video rounded-xl overflow-hidden shadow relative bg-black flex items-center justify-center">
        {error && (
            <div className="text-center text-red-400 p-4 z-20">
                <p className="font-bold text-lg mb-2">Lỗi phát nhạc</p>
                <p className="text-sm">{error}</p>
            </div>
        )}
        <div id={containerId.current} className={`w-full h-full absolute inset-0 ${error ? 'opacity-0' : 'opacity-100'}`} />
        {onClose && (
            <button onClick={onClose} className="absolute top-2 right-2 z-30 p-1.5 rounded-full bg-black bg-opacity-50 text-white hover:bg-opacity-75 focus:outline-none" aria-label="Đóng trình phát nhạc">
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z" clipRule="evenodd" /></svg>
            </button>
        )}
      </div>

      {!error && showControls && (
        <div className="flex items-center gap-2">
          <button onClick={isPlaying ? pause : play} className="px-3 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-white text-sm">
            {isPlaying ? "⏸ Tạm dừng" : "▶️ Phát"}
          </button>
          <button onClick={prev} className="px-3 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-white text-sm">⏮ Trước</button>
          <button onClick={next} className="px-3 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-white text-sm">⏭ Tiếp</button>
          <button onClick={toggleMute} className="px-3 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-white text-sm">
            {isMuted ? "🔇 Bật tiếng" : "🔊 Tắt tiếng"}
          </button>
        </div>
      )}

      {!error && startMuted && (
        <p className="text-xs text-gray-500">
          ⚠️ Trình duyệt có thể yêu cầu bạn bấm <b>Bật tiếng</b> để nghe âm thanh.
        </p>
      )}
    </div>
  );
};

export default YouTubePlayer;