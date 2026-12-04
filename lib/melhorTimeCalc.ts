// Lógica do "Melhor Time" (11 titulares + reservas diretos), compartilhada entre
// Dados/Times (melhor time de um clube) e Dados (melhor time geral da temporada).
// Veja lib/melhorTime.ts para a nota dos jogadores de linha.
import type { Jogador } from './types';
import { criarScoreLinha, StatsMelhorTimeBase } from './melhorTime';

export interface JogadorMelhorTime extends Jogador {
  stats: StatsMelhorTimeBase & { gols_sofridos: number };
}

function scoreGoleiro(j: JogadorMelhorTime): number {
  if (j.stats.minutos === 0 || j.stats.partidas === 0) return -Infinity;
  if (j.stats.gols_sofridos === 0) return j.stats.minutos;
  return j.stats.minutos / j.stats.gols_sofridos;
}

function sortBy<T>(arr: T[], fn: (x: T) => number): T[] {
  return [...arr].sort((a, b) => fn(b) - fn(a));
}

function sp(j: JogadorMelhorTime): string { return j.sub_posicao ?? ''; }

function isLD(j: JogadorMelhorTime)  { return j.posicao === 'LAT' && sp(j) === 'LD'; }
function isLE(j: JogadorMelhorTime)  { return j.posicao === 'LAT' && sp(j) === 'LE'; }
function isLAT(j: JogadorMelhorTime) { return j.posicao === 'LAT'; }
function isZAG(j: JogadorMelhorTime) { return j.posicao === 'ZAG'; }

function isVOL(j: JogadorMelhorTime) { return j.posicao === 'VOL' || (j.posicao === 'MEI' && sp(j) === 'VOL'); }
function isMC(j: JogadorMelhorTime)  { return j.posicao === 'MEI' && (sp(j) === 'MC' || sp(j) === ''); }
function isMO(j: JogadorMelhorTime)  { return j.posicao === 'MEI' && sp(j) === 'MO'; }

function isCA(j: JogadorMelhorTime)  { return j.posicao === 'ATA' && sp(j) === 'CA'; }
function isPD(j: JogadorMelhorTime)  { return j.posicao === 'ATA' && sp(j) === 'PD'; }
function isPE(j: JogadorMelhorTime)  { return j.posicao === 'ATA' && sp(j) === 'PE'; }

export interface BestTeamResult<T extends JogadorMelhorTime = JogadorMelhorTime> {
  goleiro: T | null;
  defesa: { jogador: T; role: string }[];
  meios: { jogador: T; role: string }[];
  ataque: { jogador: T; role: string }[];
  lateraisNoMeio: boolean; // para mostrar nota na UI
  nDef: number;
  nMei: number;
  nAta: number;
  reservas: ReservaMelhorTime<T>[]; // 1 reserva direto para cada titular
}

export interface ReservaMelhorTime<T extends JogadorMelhorTime = JogadorMelhorTime> {
  jogador: T | null; // null = não há outro jogador elegível para a função
  role: string;
  titular: T;        // titular que este reserva substitui
}

export function calcBestTeam<T extends JogadorMelhorTime>(jogadores: T[], totalMinutos: number): BestTeamResult<T> {
  const limiar = totalMinutos * 0.25;
  const com = jogadores.filter(j => j.stats.partidas > 0);
  // Jogadores de linha com >= 25% dos minutos totais do time
  const comLinhaBase = com.filter(j => j.posicao !== 'GOL' && j.stats.minutos >= limiar);
  // EXCEÇÃO ZAGUEIROS: sempre deve haver ao menos 1 zagueiro titular e 1 reserva.
  // Se menos de 3 zagueiros atingem (2 titulares + 1 reserva) o mínimo de minutos, os zagueiros com mais
  // minutos abaixo do corte entram no conjunto elegível.
  const zagsElegiveis = comLinhaBase.filter(isZAG).length;
  const zagsExtras = sortBy(com.filter(j => isZAG(j) && j.stats.minutos < limiar), j => j.stats.minutos)
    .slice(0, Math.max(0, 3 - zagsElegiveis));
  const comLinha = [...comLinhaBase, ...zagsExtras];
  // Nota de cada jogador de linha: 4 métricas (25% cada), comparadas com os jogadores da mesma posição
  const scoreLinha = criarScoreLinha(comLinha);

  // ── GOLEIRO ───────────────────────────────────────────────────────────────
  const goleiro = sortBy(com.filter(j => j.posicao === 'GOL'), scoreGoleiro)[0] ?? null;
  const usedIds = new Set<string>(goleiro ? [goleiro.id] : []);
  const avail = () => com.filter(j => !usedIds.has(j.id));

  // ── BLOCO DEFENSIVO ───────────────────────────────────────────────────────
  // Pool ZAG + LAT, ordenado por scoreLinha
  const defPool = sortBy(comLinha.filter(j => (isZAG(j) || isLAT(j)) && !usedIds.has(j.id)), scoreLinha);
  const top5def = defPool.slice(0, 5);

  // Buscar APENAS dentro dos top-5 o melhor LD e o melhor LE
  const bestLDinTop5 = top5def.find(isLD) ?? null;
  const bestLEinTop5 = top5def.find(isLE) ?? null;

  let defesa: { jogador: T; role: string }[] = [];
  let lateraisForaDefesa: T[] = []; // laterais que sobraram para o meio

  if (bestLDinTop5 && bestLEinTop5) {
    // 4 defensores: LD + 2 melhores ZAG dos top-5 (excluindo os laterais) + LE
    // "melhores zagueiros" = quem não é lateral e está nos top-5
    // Só zagueiros entram aqui (nunca um 3º lateral): primeiro os dos top-5 e,
    // se faltar, os melhores zagueiros restantes do grupo elegível.
    const zagsOrdenados = sortBy(comLinha.filter(isZAG), scoreLinha);
    const zagsTop5 = top5def.filter(isZAG);
    const zagsOuDef = [...zagsTop5, ...zagsOrdenados.filter(z => !zagsTop5.includes(z))].slice(0, 2);

    defesa = [
      { jogador: bestLDinTop5, role: 'LD' },
      ...zagsOuDef.map(j => ({ jogador: j, role: isLD(j) ? 'LD' : isLE(j) ? 'LE' : 'ZAG' })),
      { jogador: bestLEinTop5, role: 'LE' },
    ];
    // Laterais não entram no meio neste cenário
    lateraisForaDefesa = [];
  } else {
    // Sem um lado completo: pegar os 3 melhores ZAGs dentro dos top-5
    // (se não houver 3 ZAGs nos top-5, pegar apenas os disponíveis)
    let zagsTop5 = top5def.filter(isZAG).slice(0, 3);
    // Sem nenhum zagueiro nos top-5: garante ao menos o melhor zagueiro elegível
    if (zagsTop5.length === 0) {
      const melhorZag = sortBy(comLinha.filter(isZAG), scoreLinha)[0];
      if (melhorZag) zagsTop5 = [melhorZag];
    }
    defesa = zagsTop5.map(j => ({ jogador: j, role: 'ZAG' }));

    // Laterais que estavam nos top-5 mas não entraram na defesa ficam disponíveis para o meio
    const defIds = new Set(defesa.map(d => d.jogador.id));
    lateraisForaDefesa = top5def.filter(j => isLAT(j) && !defIds.has(j.id));
  }

  defesa.forEach(d => usedIds.add(d.jogador.id));
  const nDef = defesa.length; // 3 ou 4
  const lateraisNaDefesa = defesa.some(d => isLAT(d.jogador)); // true = laterais já foram usados na defesa

  // ── BLOCO DE MEIO-CAMPO ───────────────────────────────────────────────────
  // Pool base: VOL + MC + MO (disponíveis, já excluindo usados)
  const meiPoolBase = sortBy(comLinha.filter(j => (isVOL(j) || isMC(j) || isMO(j)) && !usedIds.has(j.id)), scoreLinha);

  // Se os laterais NÃO foram usados na defesa, tenta incluí-los no pool do meio (pool de 7)
  let meios: { jogador: T; role: string }[] = [];
  let lateraisNoMeio = false;

  if (!lateraisNaDefesa) {
    // Pool ampliado: LAT (disponíveis) + VOL + MC + MO → top-7
    const latDisponiveis = sortBy(comLinha.filter(j => isLAT(j) && !usedIds.has(j.id)), scoreLinha);
    const poolAmpliado = sortBy([...latDisponiveis, ...meiPoolBase], scoreLinha);
    const top7 = poolAmpliado.slice(0, 7);

    const ldNoTop7 = top7.find(isLD) ?? null;
    const leNoTop7 = top7.find(isLE) ?? null;

    if (ldNoTop7 && leNoTop7) {
      // Pool de 7 tem LD e LE: montar com 2 laterais + 1 VOL + 1 MC + 1 MO (5 meios)
      // ou reduzir para 4 se faltar alguma posição
      lateraisNoMeio = true;

      const excl = new Set<string>();
      excl.add(ldNoTop7.id);
      excl.add(leNoTop7.id);

      const vol = meiPoolBase.find(j => isVOL(j) && !excl.has(j.id)) ?? null;
      if (vol) excl.add(vol.id);
      const mc = meiPoolBase.find(j => isMC(j) && !excl.has(j.id)) ?? null;
      if (mc) excl.add(mc.id);
      const mo = meiPoolBase.find(j => isMO(j) && !excl.has(j.id)) ?? null;

      // Montar a lista: LD + VOL? + MC? + MO? + LE
      const centroMeio = [
        ...(vol ? [{ jogador: vol, role: 'VOL' }] : []),
        ...(mc  ? [{ jogador: mc,  role: 'MC'  }] : []),
        ...(mo  ? [{ jogador: mo,  role: 'MO'  }] : []),
      ];

      meios = [
        { jogador: ldNoTop7, role: 'LD' },
        ...centroMeio,
        { jogador: leNoTop7, role: 'LE' },
      ];
      // Marcar todos como usados
      meios.forEach(m => usedIds.add(m.jogador.id));
    } else {
      // Pool de 7 não tem LD e LE: ignorar laterais e usar regra original de 5
      lateraisNoMeio = false;
      meios = buildMeiosCom5(meiPoolBase, usedIds);
      meios.forEach(m => usedIds.add(m.jogador.id));
    }
  } else {
    // Laterais já na defesa: regra original de 5
    meios = buildMeiosCom5(meiPoolBase, usedIds);
    meios.forEach(m => usedIds.add(m.jogador.id));
  }

  const nMei = meios.length;

  // ── BLOCO DE ATAQUE ───────────────────────────────────────────────────────
  const vagasAta = 11 - 1 - nDef - nMei;

  const ataPool = sortBy(comLinha.filter(j => j.posicao === 'ATA' && !usedIds.has(j.id)), scoreLinha);
  const caPool  = ataPool.filter(isCA);
  const pdPool  = ataPool.filter(isPD);
  const pePool  = ataPool.filter(isPE);
  const semSub  = ataPool.filter(j => !j.sub_posicao);

  const pick1CA = (excl: Set<string>) => [...caPool, ...semSub].find(j => !excl.has(j.id)) ?? null;
  const pick1PD = (excl: Set<string>) => pdPool.find(j => !excl.has(j.id)) ?? null;
  const pick1PE = (excl: Set<string>) => pePool.find(j => !excl.has(j.id)) ?? null;

  let ataque: { jogador: T; role: string }[] = [];

  if (vagasAta <= 0) {
    ataque = [];
  } else if (vagasAta === 1) {
    const ca = pick1CA(usedIds);
    if (ca) ataque = [{ jogador: ca, role: 'CA' }];
  } else if (vagasAta === 2) {
    // PD e PE nos top-4? → um de cada. Senão → dois CA
    const top4 = ataPool.slice(0, 4);
    const excl = new Set(usedIds);
    if (top4.some(isPD) && top4.some(isPE)) {
      const pd = pick1PD(excl);
      if (pd) excl.add(pd.id);
      const pe = pick1PE(excl);
      ataque = [
        ...(pd ? [{ jogador: pd, role: 'PD' }] : []),
        ...(pe ? [{ jogador: pe, role: 'PE' }] : []),
      ];
      // completar com CA se faltar alguém
      while (ataque.length < 2) {
        const ataExcl = new Set([...excl, ...ataque.map(a => a.jogador.id)]);
        const ca = pick1CA(ataExcl);
        if (!ca) break;
        ataque.push({ jogador: ca, role: 'CA' });
      }
    } else {
      const ca1 = pick1CA(excl);
      if (ca1) excl.add(ca1.id);
      const ca2 = pick1CA(excl);
      ataque = [
        ...(ca1 ? [{ jogador: ca1, role: 'CA' }] : []),
        ...(ca2 ? [{ jogador: ca2, role: 'CA' }] : []),
      ];
    }
  } else {
    // 3+ vagas → 1 CA + 1 PD + 1 PE
    const excl = new Set(usedIds);
    const ca = pick1CA(excl); if (ca) excl.add(ca.id);
    const pd = pick1PD(excl); if (pd) excl.add(pd.id);
    const pe = pick1PE(excl); if (pe) excl.add(pe.id);
    ataque = [
      ...(ca ? [{ jogador: ca, role: 'CA' }] : []),
      ...(pd ? [{ jogador: pd, role: 'PD' }] : []),
      ...(pe ? [{ jogador: pe, role: 'PE' }] : []),
    ];
    // Completar vagas restantes com qualquer atacante disponível
    while (ataque.length < vagasAta) {
      const ataExcl = new Set([...excl, ...ataque.map(a => a.jogador.id)]);
      const extra = ataPool.find(j => !ataExcl.has(j.id));
      if (!extra) break;
      ataque.push({ jogador: extra, role: isCA(extra) ? 'CA' : isPD(extra) ? 'PD' : isPE(extra) ? 'PE' : 'ATA' });
    }
  }

  const nAta = ataque.length;

  // ── RESERVAS DIRETOS ──────────────────────────────────────────────────────
  // Para cada titular (na ordem GOL, defesa, meio, ataque), o melhor jogador
  // elegível da MESMA função que não esteja no time titular nem já escolhido
  // como reserva de outra vaga. Laterais sem substituto da mesma lateral caem
  // para qualquer lateral; funções de meio/ataque caem para o grupo da posição.
  const titulares: { jogador: T; role: string }[] = [
    ...(goleiro ? [{ jogador: goleiro, role: 'GOL' }] : []),
    ...defesa, ...meios, ...ataque,
  ];
  const ocupados = new Set(titulares.map(t => t.jogador.id));
  const reservas: ReservaMelhorTime<T>[] = [];
  const porRole = (role: string): ((j: JogadorMelhorTime) => boolean)[] => {
    switch (role) {
      case 'LD':  return [isLD, isLAT];
      case 'LE':  return [isLE, isLAT];
      case 'ZAG': return [isZAG];
      case 'VOL': return [isVOL, j => j.posicao === 'MEI' || j.posicao === 'VOL'];
      case 'MC':  return [isMC, j => j.posicao === 'MEI' || j.posicao === 'VOL'];
      case 'MO':  return [isMO, j => j.posicao === 'MEI' || j.posicao === 'VOL'];
      case 'CA':  return [j => isCA(j) || (j.posicao === 'ATA' && !j.sub_posicao), j => j.posicao === 'ATA'];
      case 'PD':  return [isPD, j => j.posicao === 'ATA'];
      case 'PE':  return [isPE, j => j.posicao === 'ATA'];
      default:    return [j => j.posicao === role];
    }
  };
  for (const t of titulares) {
    let escolhido: T | null = null;
    if (t.role === 'GOL') {
      escolhido = sortBy(com.filter(j => j.posicao === 'GOL' && !ocupados.has(j.id)), scoreGoleiro)[0] ?? null;
    } else {
      for (const filtro of porRole(t.role)) {
        const cand = sortBy(comLinha.filter(j => filtro(j) && !ocupados.has(j.id)), scoreLinha)[0];
        if (cand) { escolhido = cand; break; }
      }
      // EXCEÇÃO ZAGUEIROS: sem reserva elegível, usa o zagueiro com mais minutos
      // mesmo abaixo do corte de minutos.
      if (!escolhido && t.role === 'ZAG') {
        escolhido = sortBy(com.filter(j => isZAG(j) && !ocupados.has(j.id)), j => j.stats.minutos)[0] ?? null;
      }
    }
    if (escolhido) ocupados.add(escolhido.id);
    reservas.push({ jogador: escolhido, role: t.role, titular: t.jogador });
  }

  return { goleiro, defesa, meios, ataque, lateraisNoMeio, nDef, nMei, nAta, reservas };
}

// Regra original de meio-campo com pool de 5 (VOL + MC + MO)
function buildMeiosCom5<T extends JogadorMelhorTime>(
  meiPool: T[],
  usedIds: Set<string>,
): { jogador: T; role: string }[] {
  const top5 = meiPool.filter(j => !usedIds.has(j.id)).slice(0, 5);

  const cntVOL = top5.filter(isVOL).length;
  const cntMC  = top5.filter(isMC).length;
  const cntMO  = top5.filter(isMO).length;

  const roleLabel = (j: T) => isVOL(j) ? 'VOL' : isMO(j) ? 'MO' : 'MC';

  const bestOf = (fn: (j: T) => boolean, excl: Set<string>) =>
    meiPool.find(j => fn(j) && !excl.has(j.id) && !usedIds.has(j.id)) ?? null;

  if (cntVOL >= 3) {
    const excl = new Set<string>();
    const vols = top5.filter(isVOL).slice(0, 2); vols.forEach(j => excl.add(j.id));
    const mc = bestOf(isMC, excl); if (mc) excl.add(mc.id);
    const mo = bestOf(isMO, excl);
    return [...vols, ...(mc ? [mc] : []), ...(mo ? [mo] : [])].map(j => ({ jogador: j, role: roleLabel(j) }));
  }
  if (cntMC >= 3) {
    const excl = new Set<string>();
    const mcs = top5.filter(isMC).slice(0, 2); mcs.forEach(j => excl.add(j.id));
    const vol = bestOf(isVOL, excl); if (vol) excl.add(vol.id);
    const mo = bestOf(isMO, excl);
    return [...mcs, ...(vol ? [vol] : []), ...(mo ? [mo] : [])].map(j => ({ jogador: j, role: roleLabel(j) }));
  }
  if (cntMO >= 3) {
    const excl = new Set<string>();
    const mos = top5.filter(isMO).slice(0, 2); mos.forEach(j => excl.add(j.id));
    const vol = bestOf(isVOL, excl); if (vol) excl.add(vol.id);
    const mc = bestOf(isMC, excl);
    return [...mos, ...(vol ? [vol] : []), ...(mc ? [mc] : [])].map(j => ({ jogador: j, role: roleLabel(j) }));
  }

  // Nenhuma posição com 3+: se duas posições têm 2+ cada → manter os 5 do top5
  const pares = (cntVOL >= 2 ? 1 : 0) + (cntMC >= 2 ? 1 : 0) + (cntMO >= 2 ? 1 : 0);
  if (pares >= 2) {
    return top5.map(j => ({ jogador: j, role: roleLabel(j) }));
  }

  // Caso base: 1 de cada posição
  const excl = new Set<string>();
  const vol = bestOf(isVOL, excl); if (vol) excl.add(vol.id);
  const mc  = bestOf(isMC,  excl); if (mc)  excl.add(mc.id);
  const mo  = bestOf(isMO,  excl);
  return [
    ...(vol ? [vol] : []),
    ...(mc  ? [mc]  : []),
    ...(mo  ? [mo]  : []),
  ].map(j => ({ jogador: j, role: roleLabel(j) }));
}
