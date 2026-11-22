import { NextResponse } from 'next/server';
import { WEBSITE_URL } from '@/modules/auth/frame';

/** Opens the prohibited and restricted goods list on the public website (Saudi Arabia, Sudan, China). */
export function GET() {
  return NextResponse.redirect(`${WEBSITE_URL}/prohibited.html`, 302);
}
