import { supabase } from './supabase';

/**
 * Sube una imagen de perfil a Supabase Storage en el bucket 'avatars'
 * y retorna la URL pública permanente.
 */
export async function uploadAvatarImage(uri: string, userId: string): Promise<string | null> {
  try {
    const { optimizeEvidencePhoto } = await import('./evidencePhoto');
    const optimizedUri = await optimizeEvidencePhoto(uri);
    const fileName = `${userId}_${Date.now()}.jpg`;
    const filePath = `profiles/${fileName}`;

    const arrayBuffer = /^(file|content):/.test(optimizedUri)
      ? await new (await import('expo-file-system')).File(optimizedUri).arrayBuffer()
      : await (await fetch(optimizedUri)).arrayBuffer();
    if (!arrayBuffer || arrayBuffer.byteLength < 100) {
      console.error('Avatar upload produced empty/invalid buffer:', arrayBuffer?.byteLength);
      return null;
    }

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(filePath, arrayBuffer, {
        contentType: 'image/jpeg',
        upsert: true,
      });

    if (uploadError) {
      console.error('Error uploading avatar image:', uploadError);
      return null;
    }

    const { data } = supabase.storage
      .from('avatars')
      .getPublicUrl(filePath);

    return data.publicUrl;
  } catch (err) {
    console.error('Exception during avatar upload:', err);
    return null;
  }
}
