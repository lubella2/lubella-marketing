/**
 * Image upload endpoint — server-side only.
 *
 * Product/marketing images go to Supabase Storage bucket `content-images`.
 * The browser never sees the storage key. Images are shrunk client-side
 * before upload (see lib/imageResize concept) but we accept the blob here.
 *
 * Body (multipart/form-data):
 *   file:     the image file
 *   postId:   optional content_post_id to associate the asset with
 *
 * Response:
 *   { url, storage_path, file_size, width, height }
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const cookieStore = cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          cookieStore.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          cookieStore.set({ name, value: '', ...options });
        },
      } as CookieOptions,
    },
  );

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (!profile || (profile.role !== 'OWNER' && profile.role !== 'STAFF')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const formData = await request.formData();
  const file = formData.get('file') as File | null;
  const postId = formData.get('postId') as string | null;

  if (!file) {
    return NextResponse.json({ error: 'No file provided' }, { status: 400 });
  }

  // Validate file type
  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
  if (!allowedTypes.includes(file.type)) {
    return NextResponse.json(
      { error: 'Only JPEG, PNG, WebP, and GIF images are allowed.' },
      { status: 400 },
    );
  }

  // Max 5 MB
  const maxBytes = 5 * 1024 * 1024;
  if (file.size > maxBytes) {
    return NextResponse.json(
      { error: 'Image must be under 5 MB.' },
      { status: 400 },
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const safeName = file.name
    .toLowerCase()
    .replace(/[^a-z0-9.\-]/g, '-');
  const path = `content-images/${user.id}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from('content-images')
    .upload(path, buffer, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: uploadError.message || 'Upload failed.' },
      { status: 500 },
    );
  }

  const { data: urlData } = supabase.storage
    .from('content-images')
    .getPublicUrl(path);

  // If a postId is given, record the asset in content_assets
  if (postId) {
    const { error: assetError } = await supabase
      .from('content_assets')
      .insert({
        content_post_id: postId,
        asset_type: 'image',
        url: urlData.publicUrl,
        storage_path: path,
        file_size: file.size,
      });
    if (assetError) {
      // Don't fail the whole request — the image is uploaded, just not linked
      console.error('Asset link error:', assetError.message);
    }
  }

  return NextResponse.json({
    url: urlData.publicUrl,
    storage_path: path,
    file_size: file.size,
  });
}

export async function GET() {
  return NextResponse.json({ error: 'Use POST' }, { status: 405 });
}
