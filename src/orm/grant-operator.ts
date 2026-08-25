import 'dotenv/config';
import { MikroORM } from '@mikro-orm/postgresql';
import config from '../mikro-orm.config';
import { Player } from '../players/player.entity';
import { PlayerRole } from '../auth/player-role';

async function run() {
  const email = process.argv[2]?.toLowerCase();

  if (!email) {
    console.error('Uso: npm run grant:operator -- <email>');
    process.exit(1);
  }

  const orm = await MikroORM.init({ ...config, debug: false });

  try {
    const em = orm.em.fork();
    const player = await em.findOne(Player, { email });

    if (!player) {
      console.error(`Jogador nao encontrado: ${email}`);
      process.exit(1);
    }

    player.role = PlayerRole.OPERATOR;
    await em.flush();

    console.log(`${email} agora e ${PlayerRole.OPERATOR}`);
  } finally {
    await orm.close(true);
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
