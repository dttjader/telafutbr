import { NextRequest, NextResponse } from 'next/server';
import { comEditor } from '@/lib/authServer';
import { getEstadios, upsertEstadio, deleteEstadio, uid } from '@/lib/data';

export async function GET() {
  try {
    return NextResponse.json(await getEstadios());
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export function POST(req: NextRequest) { return comEditor(req, () => POSTEditor(req)); }

async function POSTEditor(req: NextRequest) {
  try {
    const body = await req.json();
    return NextResponse.json(await upsertEstadio({ ...body, id: body.id || `est-${uid()}` }), { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export function PUT(req: NextRequest) { return comEditor(req, () => PUTEditor(req)); }

async function PUTEditor(req: NextRequest) {
  try {
    return NextResponse.json(await upsertEstadio(await req.json()));
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export function DELETE(req: NextRequest) { return comEditor(req, () => DELETEEditor(req)); }

async function DELETEEditor(req: NextRequest) {
  try {
    const { id } = await req.json();
    await deleteEstadio(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
