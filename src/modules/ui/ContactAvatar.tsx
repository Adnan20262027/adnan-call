import React, { useEffect, useState } from 'react';

interface ContactAvatarProps {
  name: string;
  photoUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const AVATAR_TONES = [
  'bg-[#0B2C78] text-white',
  'bg-emerald-700 text-white',
  'bg-indigo-700 text-white',
  'bg-sky-700 text-white',
  'bg-slate-700 text-white',
];

function pickTone(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export const ContactAvatar: React.FC<ContactAvatarProps> = ({
  name,
  photoUrl,
  size = 'md',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoUrl]);

  const dims =
    size === 'sm'
      ? 'w-9 h-9 text-xs'
      : size === 'lg'
      ? 'w-14 h-14 text-lg'
      : size === 'xl'
      ? 'w-20 h-20 text-2xl'
      : 'w-11 h-11 text-sm';

  const initial = (name.trim()[0] ?? '؟').toUpperCase();

  if (photoUrl && !imgFailed) {
    return (
      <img
        src={photoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${dims} rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${dims} ${pickTone(name)} rounded-full flex items-center justify-center font-bold shrink-0 select-none`}
    >
      {initial}
    </div>
  );
};
