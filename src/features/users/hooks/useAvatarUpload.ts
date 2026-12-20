import { useEffect, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';

interface AvatarDraft {
  file: File;
  previewUrl: string;
  path: string;
  upload?: Promise<string>;
}

async function uploadAvatar(draft: AvatarDraft) {
  const avatars = createClient().storage.from('avatars');
  const { error } = await avatars.upload(draft.path, draft.file, {
    upsert: true,
    contentType: draft.file.type,
  });
  if (error) throw error;

  return avatars.getPublicUrl(draft.path).data.publicUrl;
}

export function useAvatarUpload(userId: string) {
  const draft = useRef<AvatarDraft | null>(null);

  useEffect(() => {
    return () => {
      if (draft.current) {
        URL.revokeObjectURL(draft.current.previewUrl);
        draft.current = null;
      }
    };
  }, [userId]);

  const stageAvatar = async (file: File) => {
    if (!file || !userId) {
      throw new Error('Avatar uploads require a file and userId.');
    }

    const path = `${userId}/${crypto.randomUUID()}`;
    const previewUrl = URL.createObjectURL(file);
    if (draft.current) URL.revokeObjectURL(draft.current.previewUrl);
    draft.current = { file, previewUrl, path };
    return previewUrl;
  };

  const resolveAvatar = async (avatar: string) => {
    const selected = draft.current;
    if (!selected || selected.previewUrl !== avatar) return avatar || null;

    selected.upload ??= uploadAvatar(selected).catch(error => {
      selected.upload = undefined;
      throw error;
    });
    return selected.upload;
  };

  return { stageAvatar, resolveAvatar };
}
