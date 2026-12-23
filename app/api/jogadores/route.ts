import { NextRequest, NextResponse } from 'next/server';
import { comEditor } from '@/lib/authServer';
import { getJogadores, upsertJogador, deleteJogador, uid } from '@/lib/data';
import { temporadaSelecionada } from '@/lib/temporada';
import { supabase } from '@/lib/supabase';

export async function GET() {
  try {
    return NextResponse.json(await getJogadores());
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export function POST(req: NextRequest) { return comEditor(req, () => POSTEditor(req)); }

async function POSTEditor(req: NextRequest) {
  try {
    const body = await req.json();
    const novo = { ...body, id: body.id || `j${uid()}`, transferencias: body.transferencias || [{ time_id: body.time_atual, data: new Date().toISOString().slice(0, 10) }] };
    const criado = await upsertJogador(novo);
    // Já entra no elenco da temporada selecionada, confirmado
    await supabase.from('temporada_jogadores').upsert({ temporada: await temporadaSelecionada(), jogador_id: criado.id, time_id: criado.time_atual ?? null, confirmado: true });
    return NextResponse.json(criado, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export function PUT(req: NextRequest) { return comEditor(req, () => PUTEditor(req)); }

async function PUTEditor(req: NextRequest) {
  try {
    return NextResponse.json(await upsertJogador(await req.json()));
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export function DELETE(req: NextRequest) { return comEditor(req, () => DELETEEditor(req)); }

async function DELETEEditor(req: NextRequest) {
  try {
    const { id } = await req.json();
    await deleteJogador(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
