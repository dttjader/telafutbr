import { NextRequest, NextResponse } from 'next/server';
import { comEditor } from '@/lib/authServer';
import { getPartidas, upsertPartida, deletePartida, uid } from '@/lib/data';
import { Partida } from '@/lib/types';
import { temporadaSelecionada, divisaoSelecionada } from '@/lib/temporada';

export async function GET() {
  try {
    return NextResponse.json(await getPartidas());
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export function POST(req: NextRequest) { return comEditor(req, () => POSTEditor(req)); }

async function POSTEditor(req: NextRequest) {
  try {
    const body = await req.json();
    const temporada: number = body.temporada ?? await temporadaSelecionada();
    const nova: Partida = {
      id: `p${uid()}`,
      temporada,
      divisao: body.divisao ?? await divisaoSelecionada(temporada),
      rodada: body.rodada, data: body.data, hora: body.hora,
      status: body.status || 'agendada',
      time_casa_id: body.time_casa_id, time_visitante_id: body.time_visitante_id,
      placar_casa: body.placar_casa ?? 0, placar_visitante: body.placar_visitante ?? 0,
      estadio_id: body.estadio_id, publico: body.publico ?? 0,
      acrescimo_primeiro: body.acrescimo_primeiro ?? 0, acrescimo_segundo: body.acrescimo_segundo ?? 0,
      tecnico_casa_id: body.tecnico_casa_id ?? null, tecnico_visitante_id: body.tecnico_visitante_id ?? null,
      arbitragem: body.arbitragem ?? { principal: '', assistente1: '', assistente2: '', quarto: '', var: '' },
      escalacao_casa: [], escalacao_visitante: [], gols: [], cartoes: [], substituicoes: [],
      stats_jogadores: [],
    };
    return NextResponse.json(await upsertPartida(nova), { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export function PUT(req: NextRequest) { return comEditor(req, () => PUTEditor(req)); }

async function PUTEditor(req: NextRequest) {
  try {
    return NextResponse.json(await upsertPartida(await req.json()));
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export function DELETE(req: NextRequest) { return comEditor(req, () => DELETEEditor(req)); }

async function DELETEEditor(req: NextRequest) {
  try {
    const { id } = await req.json();
    await deletePartida(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
