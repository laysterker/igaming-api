import 'dotenv/config';
import { MikroORM } from '@mikro-orm/postgresql';
import type { EntityManager } from '@mikro-orm/postgresql';
import { hash } from 'bcryptjs';
import config from '../mikro-orm.config';
import { PlayerRole } from '../auth/player-role';
import { Player } from '../players/player.entity';
import { Wallet } from '../wallet/wallet.entity';
import { LedgerEntry, LedgerEntryType } from '../wallet/ledger-entry.entity';
import { GameRound, RoundStatus } from '../game/game-round.entity';
import { Bet, BetStatus } from '../game/bet.entity';

/**
 * Popula o banco com um historico realista para exercitar os filtros do
 * dashboard (from/to, bucket hora/dia/semana, status da rodada, minBets).
 *
 * Uso:
 *   npm run seed              -> insere; aborta se ja existir seed
 *   npm run seed -- --fresh   -> DERRUBA E RECRIA O SCHEMA INTEIRO, depois insere
 *
 * Invariantes respeitadas (as mesmas que /analytics/integrity confere):
 *   - wallet.balance == SUM(ledger_entries.amount) da carteira
 *   - toda aposta tem um lancamento BET_PLACED com referenceId = bet.id
 *   - toda aposta WON com payout > 0 tem um BET_WON com referenceId = bet.id
 *   - nenhum lancamento de aposta aponta para bet inexistente
 */

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

/** Dominio marcador: so o que termina nele foi criado por este script. */
const SEED_DOMAIN = '@seed.local';

/** Senha unica para todas as contas criadas aqui (ambiente de estudo). */
const SEED_PASSWORD = process.env.SEED_PASSWORD ?? 'operator123';

/** Janela historica. Cobre ~8 semanas, entao bucket=week tem o que agrupar. */
const DAYS = 60;

/** Semente fixa: rodar de novo com --fresh gera exatamente os mesmos numeros. */
const SEED_RNG = 20260825;

/**
 * Cada tipo de rodada tem N opcoes e paga `multiplierBps`. Como o jogador
 * escolhe uniformemente e o vencedor tambem sai uniforme, o RTP e
 * multiplicador / numero de opcoes. Todos aqui pagam 95% -> a casa fica com
 * ~5% de margem, que e a ordem de grandeza real. Sem esse cuidado o dashboard
 * mostraria margem de 30%+ e o numero nao ensinaria nada.
 */
const ROUND_TYPES = [
  { options: ['vermelho', 'preto'], multiplierBps: 19_000, weight: 6 },
  { options: ['vermelho', 'preto', 'verde'], multiplierBps: 28_500, weight: 3 },
  { options: ['1', '2', '3', '4', '5', '6'], multiplierBps: 57_000, weight: 1 },
];

/** Valores de aposta em fichas (inteiro, menor unidade). Os baixos saem mais. */
const BET_AMOUNTS = [
  { value: 100, weight: 10 },
  { value: 250, weight: 8 },
  { value: 500, weight: 6 },
  { value: 1_000, weight: 4 },
  { value: 2_500, weight: 2 },
  { value: 5_000, weight: 1 },
];

/**
 * Peso por hora do dia (0..23). Pico a noite, vale de madrugada.
 * E o que faz o bucket=hour do dashboard desenhar uma curva, nao uma reta.
 */
const HOUR_WEIGHTS = [
  2, 1, 1, 1, 1, 1, 2, 3, 4, 5, 5, 6, 7, 7, 7, 8, 9, 11, 14, 16, 17, 15, 10, 5,
];

/**
 * Perfis de jogador. `chance` e a probabilidade de entrar numa rodada que
 * acontece enquanto ele esta ativo; `window` recorta o trecho do periodo em
 * que ele joga — e isso que faz o filtro de data mudar o ranking de jogadores.
 */
const PROFILES = [
  // whales: apostam alto, o periodo inteiro
  { count: 3, chance: 0.55, stakeBias: 2.2, window: [0, 1] },
  // regulares: presenca constante
  { count: 8, chance: 0.3, stakeBias: 1, window: [0, 1] },
  // veteranos que pararam: so na primeira metade
  { count: 5, chance: 0.35, stakeBias: 1, window: [0, 0.45] },
  // novatos: so no ultimo terco
  { count: 6, chance: 0.35, stakeBias: 0.7, window: [0.65, 1] },
  // casuais: quase nao aparecem, e o que da sentido ao filtro minBets
  { count: 8, chance: 0.04, stakeBias: 0.6, window: [0, 1] },
];

const FIRST_NAMES = [
  'Ana',
  'Bruno',
  'Carla',
  'Diego',
  'Elisa',
  'Fabio',
  'Gabi',
  'Henrique',
  'Isadora',
  'Joao',
  'Karina',
  'Lucas',
  'Marina',
  'Nelson',
  'Olivia',
  'Pedro',
  'Queila',
  'Rafael',
  'Sofia',
  'Thiago',
  'Ursula',
  'Victor',
  'Wanda',
  'Yuri',
  'Zeca',
  'Beatriz',
  'Caio',
  'Daniela',
  'Eduardo',
  'Fernanda',
];

const LAST_NAMES = [
  'Alves',
  'Barbosa',
  'Cardoso',
  'Dias',
  'Esteves',
  'Freitas',
  'Gomes',
  'Horta',
  'Iglesias',
  'Junqueira',
  'Klein',
  'Lima',
  'Moraes',
  'Nunes',
];

/* ------------------------------------------------------------------ */
/* Aleatoriedade deterministica                                        */
/* ------------------------------------------------------------------ */

/** mulberry32: PRNG minusculo. Mesma semente => mesma sequencia => seed reproduzivel. */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;

  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const rng = makeRng(SEED_RNG);

/** Inteiro em [min, max]. */
function intBetween(min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

/** Sorteio ponderado: peso maior sai mais vezes. */
function pickWeighted<T extends { weight: number }>(items: readonly T[]): T {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let roll = rng() * total;

  for (const item of items) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }

  return items[items.length - 1];
}

/** Sorteia uma hora do dia respeitando HOUR_WEIGHTS. */
function pickHour(): number {
  const total = HOUR_WEIGHTS.reduce((sum, weight) => sum + weight, 0);
  let roll = rng() * total;

  for (let hour = 0; hour < HOUR_WEIGHTS.length; hour += 1) {
    roll -= HOUR_WEIGHTS[hour];
    if (roll <= 0) return hour;
  }

  return 20;
}

/* ------------------------------------------------------------------ */
/* Estado e helpers                                                    */
/* ------------------------------------------------------------------ */

/**
 * Estado que o script carrega por jogador. `balance` espelha o saldo corrente
 * pra montar o `balanceAfter` de cada lancamento sem reler o banco.
 */
interface SeedPlayer {
  player: Player;
  wallet: Wallet;
  balance: number;
  chance: number;
  stakeBias: number;
  activeFrom: number;
  activeTo: number;
  bets: number;
}

/**
 * Unico ponto que escreve no ledger. Aplica o delta no saldo em memoria e
 * grava o `balanceAfter` ja atualizado — e assim que o balance da carteira
 * continua igual a SUM(amount) no fim.
 */
function post(
  em: EntityManager,
  seedPlayer: SeedPlayer,
  amount: number,
  type: LedgerEntryType,
  when: Date,
  referenceId?: string,
): void {
  seedPlayer.balance += amount;

  const entry = new LedgerEntry();
  entry.wallet = seedPlayer.wallet;
  entry.amount = amount;
  entry.type = type;
  entry.balanceAfter = seedPlayer.balance;
  entry.referenceId = referenceId;
  entry.createdAt = when;

  em.persist(entry);
}

/** Data a `daysAgo` dias de hoje, na hora/minuto pedidos. */
function at(daysAgo: number, hour: number, minute: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, minute, intBetween(0, 59), 0);
  return date;
}

/* ------------------------------------------------------------------ */
/* Seed                                                                */
/* ------------------------------------------------------------------ */

async function createPlayers(em: EntityManager): Promise<SeedPlayer[]> {
  // bcrypt e caro de proposito: hasheia uma vez e reusa em todas as contas.
  const passwordHash = await hash(SEED_PASSWORD, 10);
  const used = new Set<string>();
  const seedPlayers: SeedPlayer[] = [];

  /** Cria player + wallet zerada. O saldo so sobe via lancamento no ledger. */
  const create = (
    name: string,
    email: string,
    role: PlayerRole,
    profile: { chance: number; stakeBias: number; window: number[] },
    createdAt: Date,
  ): void => {
    const player = new Player();
    player.name = name;
    player.email = email;
    player.passwordHash = passwordHash;
    player.role = role;
    player.createdAt = createdAt;

    const wallet = new Wallet();
    wallet.player = player;
    wallet.balance = 0;
    wallet.createdAt = createdAt;
    wallet.updatedAt = createdAt;

    em.persist([player, wallet]);

    seedPlayers.push({
      player,
      wallet,
      balance: 0,
      chance: profile.chance,
      stakeBias: profile.stakeBias,
      activeFrom: profile.window[0],
      activeTo: profile.window[1],
      bets: 0,
    });
  };

  // Conta que loga no /dashboard. Tambem aposta, senao fica orfa nos relatorios.
  create(
    'Operador',
    `operator${SEED_DOMAIN}`,
    PlayerRole.OPERATOR,
    { chance: 0.1, stakeBias: 1, window: [0, 1] },
    at(DAYS, 9, 0),
  );

  for (const profile of PROFILES) {
    for (let i = 0; i < profile.count; i += 1) {
      // Nome unico: sorteia ate achar um par que ainda nao saiu.
      let name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
      while (used.has(name)) {
        name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
      }
      used.add(name);

      const email = `${name.toLowerCase().replace(/\s+/g, '.')}${SEED_DOMAIN}`;

      // Cadastro cai no inicio da janela de atividade do perfil.
      const signupDay = Math.round(DAYS * (1 - profile.window[0]));

      create(name, email, PlayerRole.PLAYER, profile, at(signupDay, 12, 0));
    }
  }

  return seedPlayers;
}

/** Recarga quando o saldo nao cobre mais uma sequencia de apostas. */
function topUpIfNeeded(
  em: EntityManager,
  seedPlayer: SeedPlayer,
  when: Date,
): void {
  if (seedPlayer.balance >= 5_000) return;

  // Valores redondos, proporcionais ao perfil de aposta.
  const amount = Math.round(intBetween(10, 40) * 1_000 * seedPlayer.stakeBias);
  post(em, seedPlayer, amount, LedgerEntryType.DEPOSIT, when);
}

async function run(): Promise<void> {
  const fresh = process.argv.includes('--fresh');
  const orm = await MikroORM.init({ ...config, debug: false });

  try {
    if (fresh) {
      // schema.refresh() = drop + create. Apaga TUDO, nao so o que o seed criou.
      console.log('--fresh: derrubando e recriando o schema inteiro...');
      await orm.schema.refresh();
    }

    const em = orm.em.fork() as EntityManager;

    // Sem --fresh, rodar duas vezes esbarraria no unique de email. Avisa antes.
    const existing = await em.count(Player, {
      email: { $like: `%${SEED_DOMAIN}` },
    });

    if (existing > 0) {
      console.error(
        `Ja existem ${existing} contas ${SEED_DOMAIN} no banco.\n` +
          'Rode `npm run seed -- --fresh` para recriar do zero.',
      );
      process.exit(1);
    }

    const seedPlayers = await createPlayers(em);
    let roundCount = 0;
    let betCount = 0;

    // Cada volta do laco e um dia: de DAYS-1 dias atras ate hoje.
    for (let daysAgo = DAYS - 1; daysAgo >= 0; daysAgo -= 1) {
      // Progresso 0..1 dentro da janela: diz quem ja/ainda esta ativo.
      const progress = (DAYS - 1 - daysAgo) / (DAYS - 1);
      const weekday = at(daysAgo, 12, 0).getDay();

      // Fim de semana move mais rodadas que dia util.
      const isWeekend = weekday === 0 || weekday === 6;
      const roundsToday = isWeekend ? intBetween(10, 16) : intBetween(5, 11);

      for (let i = 0; i < roundsToday; i += 1) {
        const type = pickWeighted(ROUND_TYPES);
        const openedAt = at(daysAgo, pickHour(), intBetween(0, 59));

        const round = new GameRound();
        round.payoutMultiplierBps = type.multiplierBps;
        round.openedAt = openedAt;

        /**
         * As ultimas rodadas de hoje ficam paradas em OPEN/CLOSED de proposito:
         * sem isso o filtro de status do dashboard so teria SETTLED pra mostrar.
         */
        const stillOpen = daysAgo === 0 && i >= roundsToday - 3;
        const closedOnly = daysAgo === 0 && i === roundsToday - 4;

        // Vencedor sorteado agora, mas so revelado se a rodada liquidar.
        const winner = pick(type.options);

        if (!stillOpen) {
          round.status = RoundStatus.CLOSED;
          round.closedAt = new Date(openedAt.getTime() + 90_000);

          if (!closedOnly) {
            round.status = RoundStatus.SETTLED;
            round.winningSelection = winner;
            round.settledAt = new Date(openedAt.getTime() + 120_000);
          }
        }

        em.persist(round);
        roundCount += 1;

        for (const seedPlayer of seedPlayers) {
          // Fora da janela do perfil, o jogador nem aparece nesta rodada.
          if (progress < seedPlayer.activeFrom) continue;
          if (progress > seedPlayer.activeTo) continue;
          if (rng() > seedPlayer.chance) continue;

          topUpIfNeeded(em, seedPlayer, new Date(openedAt.getTime() - 60_000));

          const base = pickWeighted(BET_AMOUNTS).value;
          const amount = Math.max(
            100,
            Math.round((base * seedPlayer.stakeBias) / 100) * 100,
          );

          if (amount > seedPlayer.balance) continue;

          const bet = new Bet();
          bet.round = round;
          bet.player = seedPlayer.player;
          bet.amount = amount;
          bet.selection = pick(type.options);
          bet.createdAt = new Date(openedAt.getTime() + intBetween(1, 80_000));

          em.persist(bet);
          betCount += 1;
          seedPlayer.bets += 1;

          // Debito entra sempre, inclusive em rodada que ainda nao liquidou.
          post(
            em,
            seedPlayer,
            -amount,
            LedgerEntryType.BET_PLACED,
            bet.createdAt,
            bet.id,
          );

          // Rodada OPEN/CLOSED: aposta fica PENDING, sem credito. E o esperado.
          if (round.status !== RoundStatus.SETTLED) continue;

          if (bet.selection === winner) {
            bet.status = BetStatus.WON;
            bet.payout = Math.round((amount * type.multiplierBps) / 10_000);

            post(
              em,
              seedPlayer,
              bet.payout,
              LedgerEntryType.BET_WON,
              round.settledAt!,
              bet.id,
            );
          } else {
            bet.status = BetStatus.LOST;
          }
        }
      }

      // Flush por dia: transacao curta e consumo de memoria estavel.
      await em.flush();
    }

    /**
     * Um punhado de ADJUSTMENT — correcao manual e lancamento novo, nunca
     * UPDATE. Da um quarto tipo pro grafico de movimento do ledger.
     */
    for (const seedPlayer of seedPlayers.slice(0, 4)) {
      post(
        em,
        seedPlayer,
        intBetween(1, 5) * 500,
        LedgerEntryType.ADJUSTMENT,
        at(intBetween(1, DAYS - 1), 10, intBetween(0, 59)),
      );
    }

    // Ultimo passo: o saldo da carteira passa a valer a soma do ledger.
    for (const seedPlayer of seedPlayers) {
      seedPlayer.wallet.balance = seedPlayer.balance;
    }

    await em.flush();

    const active = seedPlayers.filter((seed) => seed.bets > 0).length;

    console.log(
      [
        '',
        'Seed concluido.',
        `  jogadores : ${seedPlayers.length} (${active} apostaram)`,
        `  rodadas   : ${roundCount}`,
        `  apostas   : ${betCount}`,
        `  periodo   : ultimos ${DAYS} dias`,
        '',
        `  login do painel: operator${SEED_DOMAIN} / ${SEED_PASSWORD}`,
        '',
      ].join('\n'),
    );
  } finally {
    await orm.close(true);
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
