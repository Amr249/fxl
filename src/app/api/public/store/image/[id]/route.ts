import { readStoreImage } from '@/modules/store/images';

// A store picture uploaded by management, for the website and the customer portal: no sign-in.
// Only the "store/" part of the bucket is reachable from here, and only ids of the form "<uuid>.jpg|png|webp"
// (checked in readStoreImage), so customer documents and every other file stay behind /api/files.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const img = await readStoreImage(id).catch(() => null);
  if (!img) return new Response(null, { status: 404, headers: { 'access-control-allow-origin': '*' } });
  return new Response(img.bytes as BodyInit, {
    headers: {
      'content-type': img.mime,
      'content-length': String(img.bytes.byteLength),
      'cache-control': 'public, max-age=86400',
      'access-control-allow-origin': '*',
      'x-content-type-options': 'nosniff',
    },
  });
}
