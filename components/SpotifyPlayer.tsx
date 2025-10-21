import React from 'react';

type Props = {
  uri: string;
  onClose?: () => void;
};

const SpotifyPlayer: React.FC<Props> = ({ uri, onClose }) => {
  if (!uri) return null;

  // Validate and parse the URI
  const parts = uri.split(':');
  if (parts.length !== 3 || parts[0] !== 'spotify' || !['album', 'playlist', 'track'].includes(parts[1])) {
    return (
        <div className="w-full max-w-3xl aspect-video rounded-xl bg-black flex flex-col items-center justify-center gap-3 text-red-400 p-4 animate-fade-in">
             <style>{`
                @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
                .animate-fade-in { animation: fadeIn 0.5s ease-out forwards; }
            `}</style>
             <p className="font-bold text-lg mb-2">Lỗi liên kết Spotify</p>
             <p className="text-sm">Mochi không thể tìm thấy liên kết Spotify hợp lệ.</p>
        </div>
    );
  }
  const type = parts[1];
  const id = parts[2];
  const embedSrc = `https://open.spotify.com/embed/${type}/${id}?utm_source=generator`;

  return (
    <div className="w-full flex flex-col items-center gap-3 animate-fade-in">
      <style>{`
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        .animate-fade-in { animation: fadeIn 0.5s ease-out forwards; }
      `}</style>
      <div className="w-full max-w-3xl aspect-video rounded-xl overflow-hidden shadow relative bg-black flex items-center justify-center">
        <iframe
          src={embedSrc}
          width="100%"
          height="100%"
          style={{ minHeight: '360px' }}
          frameBorder="0"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          loading="lazy"
          title="Spotify Music Player"
        ></iframe>
        {onClose && (
          <button onClick={onClose} className="absolute top-2 right-2 z-10 p-1.5 rounded-full bg-black bg-opacity-50 text-white hover:bg-opacity-75 focus:outline-none" aria-label="Đóng trình phát nhạc">
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z" clipRule="evenodd" /></svg>
          </button>
        )}
      </div>
       <p className="text-xs text-gray-500">
          ⚠️ Trình phát Spotify có thể yêu cầu đăng nhập để có trải nghiệm tốt nhất.
        </p>
    </div>
  );
};

export default SpotifyPlayer;
