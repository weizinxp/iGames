// Configurações e dados do jogo
export const MIN_PER_SEC = 2;            // minutos de jogo por segundo real na velocidade 1x
export const START_MONEY = 3000;
export const START_TIME = 7 * 60;        // Dia 1, 07:00
export const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
export const SIDEWALK_N = -4.3;
export const SIDEWALK_S = 4.3;
export const LOT_FRONT = -5.6;
export const ANNEX_D = 7;
export const CT_ZONE = { x0: 15.5, x1: 38.5, z0: -48, z1: -30.6 }; // terreno do CT do clube, atrás do Lote Vizinho, colado na rua lateral                 // ampliação do terreno: metros a mais nos fundos
export const NIGHT_START = 19;           // sem iluminação, não há jogos a partir deste horário

export const LOTS = [
  { id: 'A', name: 'Terreno do Bairro', cx: 0, w: 24, d: 17, price: 1500, rep: 0, demand: 1.0, where: 'Rua das Palmeiras, no coração do bairro', fw: 15, fd: 9 },
  { id: 'B', name: 'Lote Vizinho', cx: 27, w: 24, d: 17, price: 3800, rep: 5, demand: 1.0, where: 'Rua das Palmeiras, ao lado do primeiro campo', fw: 15, fd: 9 },
  { id: 'C', name: 'Lote da Esquina', cx: -27, w: 24, d: 17, price: 5200, rep: 12, demand: 1.15, where: 'Esquina movimentada (+15% de clientes)', fw: 15, fd: 9 },
  { id: 'D', name: 'Terreno Grande', cx: 62, w: 34, d: 23, price: 16000, rep: 30, demand: 1.25, where: 'Perto da avenida (+25% de clientes)', fw: 21, fd: 13, big: true },
  { id: 'E', name: 'Área da Avenida', cx: -62, w: 34, d: 23, price: 24000, rep: 50, demand: 1.4, where: 'Avenida principal (+40% de clientes)', fw: 21, fd: 13, big: true },
];
for (const l of LOTS) l.cz = LOT_FRONT - l.d / 2;
export const LOT_BY_ID = Object.fromEntries(LOTS.map(l => [l.id, l]));

// Acesso à ampliação dos fundos (coordenadas locais do lote): pela beira da rua lateral quando o lote
// encosta numa, senão por um caminho no corredor de grama à direita. gateZ = meio da ampliação.
export const SIDE_STREETS = [-42, 42];
export function annexAccess(l) {
  const hw = l.w / 2, hd = l.d / 2, gateZ = -(hd + ANNEX_D / 2);
  for (const s of [1, -1]) {
    const edge = l.cx + s * hw;
    for (const sx of SIDE_STREETS) {
      const gap = s * (sx - edge) - 2.5;
      if (gap > -0.1 && gap < 1.5) return { side: s, mode: 'street', laneX: sx - s * 1.8 - l.cx, gateZ, hw, hd };
    }
  }
  return { side: 1, mode: 'path', laneX: hw + 1.5, gateZ, hw, hd };
}
// pontos (mundo) da calçada até logo depois do portão da área de lazer
export function annexRoute(l, j = 0.3) {
  const A = annexAccess(l), lane = l.cx + A.laneX, gz = l.cz + A.gateZ;
  const r = () => (Math.random() - 0.5) * 2 * j;
  return [{ x: lane + r(), z: SIDEWALK_N + r() }, { x: lane + r(), z: gz + r() }, { x: l.cx + A.side * (A.hw - 1.2), z: gz + r() * 1.3 }];
}
// planeja a caminhada até t sem atravessar o campo: entra/sai da área de lazer pelo caminho
// st = { inA: está na área de lazer, out: está fora do lote (calçada) }
export function planWalk(l, st, plan, t, extra = {}) {
  const back = l.cz - l.d / 2, front = l.cz + l.d / 2;
  const toA = t.z < back, toOut = t.z > front;
  if (toA && !st.inA) {
    if (!st.out) plan.push({ go: { x: l.cx + (Math.random() - 0.5) * 1.6, z: front - 0.8 } }, { go: { x: l.cx + (Math.random() - 0.5) * 2, z: SIDEWALK_N + (Math.random() - 0.5) } });
    for (const p of annexRoute(l)) plan.push({ go: p });
    st.inA = true; st.out = false;
  } else if (!toA && st.inA) {
    for (const p of annexRoute(l).reverse()) plan.push({ go: p });
    st.inA = false; st.out = true;
  }
  if (!toA && !toOut && st.out) { plan.push({ go: { x: l.cx + (Math.random() - 0.5) * 1.6, z: front - 0.8 } }); st.out = false; }
  if (toOut && !st.out && !st.inA) { plan.push({ go: { x: l.cx + (Math.random() - 0.5) * 1.6, z: front - 0.8 } }); st.out = true; }
  plan.push({ go: t, ...extra });
}

export const LEVELS = [null,
  { name: 'Campinho Simples', maint: 20, suggested: 60, cap: 8, sat: 0, budget: 1,
    features: ['Campo de terra', 'Traves de madeira', 'Redes simples', 'Sem iluminação'] },
  { name: 'Campo de Bairro', cost: 2800, rep: 12, maint: 45, suggested: 90, cap: 10, sat: 12, budget: 1.4,
    features: ['Gramado melhorado', 'Traves metálicas', 'Redes resistentes', 'Cercas', 'Bancos'] },
  { name: 'Society', cost: 9500, rep: 35, maint: 110, suggested: 140, cap: 12, sat: 25, budget: 2.0, lit: true,
    features: ['Grama sintética', 'Alambrado', 'Iluminação', 'Vestiário', 'Bancos de reservas', 'Arquibancada'] },
  { name: 'Complexo Esportivo', cost: 30000, rep: 55, maint: 220, suggested: 200, cap: 14, sat: 32, budget: 2.6, lit: true, bigOnly: true,
    features: ['Grande arquibancada', 'Estacionamento pago', 'Lanchonete', 'Recepção', 'Loja esportiva', 'Academia'] },
  { name: 'Arena Profissional', cost: 120000, rep: 75, maint: 600, suggested: 350, cap: 14, sat: 42, budget: 3.4, lit: true, bigOnly: true,
    features: ['Campo oficial', 'Gramado profissional', 'Arquibancadas em volta', 'Cabines de imprensa', 'Iluminação de estádio', 'Bilheterias', 'Jogos de times grandes'] },
];

export const STEPS = [
  { key: 'cleared', label: 'Limpar o espaço', icon: '🧹', cost: 300, duration: 90, desc: 'Retira mato, pedras e entulho.' },
  { key: 'soil', label: 'Preparar o solo', icon: '🚜', cost: 400, duration: 120, desc: 'Nivela e compacta a terra.' },
  { key: 'goals', label: 'Comprar traves de madeira', icon: '🥅', cost: 350, desc: 'Um par de traves simples.' },
  { key: 'nets', label: 'Instalar redes', icon: '🕸️', cost: 150, desc: 'Redes simples nas traves.' },
  { key: 'lines', label: 'Marcar as linhas', icon: '📏', cost: 120, desc: 'Linhas de cal no campo.' },
  { key: 'opened', label: 'Abrir o empreendimento', icon: '🎉', cost: 0, desc: 'Começar a receber reservas.' },
];

export const ITEMS = {
  tree:    { name: 'Árvore', icon: '🌳', w: 1, d: 1, cost: 80, maint: 0, beauty: 2 },
  flowers: { name: 'Canteiro de flores', icon: '🌷', w: 1, d: 1, cost: 45, maint: 0, beauty: 1.5 },
  bench:   { name: 'Banco', icon: '🪑', w: 2, d: 1, cost: 120, maint: 1, beauty: 2.5, desc: 'Clientes descansam depois do jogo.' },
  bin:     { name: 'Lixeira', icon: '🗑️', w: 1, d: 1, cost: 50, maint: 1, beauty: 1.5 },
  water:   { name: 'Bebedouro', icon: '🚰', w: 1, d: 1, cost: 160, maint: 2, beauty: 2.5 },
  lamp:    { name: 'Poste de luz', icon: '💡', w: 1, d: 1, cost: 220, maint: 3, beauty: 1.5 },
  flood:   { name: 'Refletor', icon: '🔦', w: 1, d: 1, cost: 550, maint: 6, beauty: 0, rep: 5, desc: 'Com 2 refletores no terreno, o campo funciona à noite.' },
  bleacher: { name: 'Arquibancada pequena', icon: '🏟️', w: 4, d: 2, cost: 1200, maint: 8, beauty: 2, rep: 10, desc: 'Lugar para a torcida sentar. Mais torcida deixa os clientes mais felizes.' },
  drinks:  { name: 'Máquina de bebidas', icon: '🥤', w: 1, d: 1, cost: 450, maint: 4, beauty: 1, rep: 2, vendor: [4, 8], desc: 'Vende refrigerante e água durante e depois dos jogos.' },
  icecream: { name: 'Carrinho de sorvete', icon: '🍦', w: 1, d: 1, cost: 650, maint: 5, beauty: 2, rep: 6, vendor: [5, 10], desc: 'Sorvete para jogadores e torcida. Vende mais com calor (de dia).' },
  store:   { name: 'Loja do clube', icon: '👕', w: 3, d: 2, cost: 4000, maint: 20, beauty: 3, rep: 20, desc: 'Vende camisas e produtos com a sua marca. Mais torcida = mais vendas. Torcedores passam a usar as suas cores.' },
  snack:   { name: 'Barraquinha de lanche', icon: '🌭', w: 2, d: 2, cost: 900, maint: 12, beauty: 3, rep: 8, vendor: [6, 16], desc: 'Clientes e torcida compram lanche.' },
};

export const GROUPS = {
  criancas:     { name: 'Crianças', icon: '🧒', size: [6, 10], scale: 0.72, budget: [45, 80], speed: 2.4, skill: 0.35, rep: 0,
                  hours: (h) => (h >= 8 && h < 18 ? 1.2 : h < 20 ? 0.4 : 0.05) },
  adolescentes: { name: 'Adolescentes', icon: '🧑', size: [8, 10], scale: 0.86, budget: [55, 95], speed: 2.9, skill: 0.5, rep: 0,
                  hours: (h) => (h >= 13 && h < 21 ? 1.1 : 0.4) },
  adultos:      { name: 'Adultos do bairro', icon: '👨', size: [8, 10], scale: 1, budget: [85, 145], speed: 2.7, skill: 0.55, rep: 3,
                  hours: (h) => (h >= 18 ? 1.3 : h >= 7 && h < 9 ? 0.6 : 0.25) },
  amigos:       { name: 'Grupo de amigos', icon: '👥', size: [6, 10], scale: 0.98, budget: [75, 125], speed: 2.8, skill: 0.5, rep: 0,
                  hours: () => 0.8 },
  escolinha:    { name: 'Escolinha', icon: '🎓', size: [9, 11], scale: 0.74, budget: [110, 170], speed: 2.4, skill: 0.45, rep: 12, coach: true,
                  hours: (h, wd) => (wd < 5 && h >= 8 && h < 18 ? 1.2 : 0.1) },
  amador:       { name: 'Time amador', icon: '🏆', size: [10, 12], scale: 1.02, budget: [130, 200], speed: 3.1, skill: 0.72, rep: 25, minLevel: 2,
                  hours: (h, wd) => (h >= 19 || wd >= 5 ? 1.2 : 0.15) },
};

// Grupos especiais (não aparecem na procura normal)
GROUPS.torneio = { name: 'Campeonato', icon: '🏆', size: [10, 12], scale: 1, budget: [0, 0], speed: 3.0, skill: 0.68, rep: 999, hours: () => 0 };
GROUPS.grande = { name: 'Time grande', icon: '⭐', size: [12, 12], scale: 1.04, budget: [0, 0], speed: 3.4, skill: 0.88, rep: 999, hours: () => 0 };
GROUPS.clube = { name: 'Escolinha do clube', icon: '⚽', size: [10, 12], scale: 0.74, budget: [0, 0], speed: 2.4, skill: 0.45, rep: 999, coach: true, hours: () => 0 };

export const STAFF_ROLES = {
  recepcionista: { name: 'Recepcionista', icon: '🧾', wage: 60, rep: 0, shirt: '#f0e6d2', shorts: '#3b4a5a', desc: 'Atende o telefone: +20% de reservas e o dobro de reservas de última hora.' },
  zelador: { name: 'Zelador', icon: '🧹', wage: 55, rep: 0, shirt: '#4f7f3a', shorts: '#3b3b3b', cap: '#4f7f3a', desc: 'Cuida do gramado toda hora e deixa o lugar mais limpo.' },
  atendente: { name: 'Atendente', icon: '🧃', wage: 50, rep: 4, shirt: '#e64b3c', shorts: '#2c3e50', cap: '#e64b3c', desc: 'Vende 60% mais nas barracas e máquinas.' },
  seguranca: { name: 'Segurança', icon: '🛡️', wage: 70, rep: 10, shirt: '#222831', shorts: '#222831', desc: 'Deixa as noites tranquilas e é exigido em campeonatos e jogos grandes.' },
  fotografo: { name: 'Fotógrafo', icon: '📸', wage: 65, rep: 8, shirt: '#c8a96b', shorts: '#3b3b3b', cap: '#2d2d2d', desc: 'Fotografa os jogos: artilheiros, hat-tricks e o campeão erguendo a taça saem com foto no jornal (+reputação).' },
  treinador: { name: 'Treinador', icon: '📋', wage: 90, rep: 15, shirt: '#2e5aac', shorts: '#2e5aac', desc: 'Abre a escolinha do clube: aulas fixas de segunda a sexta (9h e 16h) que pagam mensalidade.' },
};

export const WEATHER = {
  sol: { name: 'Ensolarado', icon: '🌤️', demand: 1 },
  nublado: { name: 'Nublado', icon: '⛅', demand: 0.95 },
  chuva: { name: 'Chuva', icon: '🌧️', demand: 0.55 },
  calor: { name: 'Calor forte', icon: '🔥', demand: 0.9 },
};
// Times grandes (nomes genéricos que lembram clubes, sem marcas reais)
export const BIG_TEAMS = [
  { name: 'Alvinegro da Capital', colors: ['#111111', '#ffffff'], pop: 1.0 },
  { name: 'Rubro-Negro Carioca', colors: ['#c8102e', '#111111'], pop: 1.0 },
  { name: 'Tricolor Paulista', colors: ['#ffffff', '#d50000'], pop: 0.9 },
  { name: 'Alviverde Paulistano', colors: ['#00663a', '#ffffff'], pop: 0.95 },
  { name: 'Celeste Mineiro', colors: ['#1c3f94', '#ffffff'], pop: 0.85 },
  { name: 'Galo Alvinegro Mineiro', colors: ['#1a1a1a', '#f2f2f2'], pop: 0.85 },
  { name: 'Imortal Tricolor Gaúcho', colors: ['#0d80bf', '#111111'], pop: 0.85 },
  { name: 'Colorado do Sul', colors: ['#e30613', '#ffffff'], pop: 0.85 },
  { name: 'Peixe Praiano', colors: ['#ffffff', '#111111'], pop: 0.8 },
  { name: 'Cruzmaltino da Colina', colors: ['#111111', '#ffffff'], pop: 0.85 },
  { name: 'Leão do Norte', colors: ['#d71920', '#f2c200'], pop: 0.7 },
  { name: 'Tricolor de Aço Baiano', colors: ['#0055a4', '#e30613'], pop: 0.7 },
];

// desgaste do gramado por partida, por nível
export const WEAR = [0, 1.6, 3.0, 1.2, 1.0, 1.4];

export const GROUP_NAMES = {
  criancas: ['Turma da Rua 5', 'Pequenos Craques', 'Molecada do Bairro', 'Turminha da Praça'],
  adolescentes: ['Galera do Colégio', 'Os Brabos', 'Resenha FC', 'Turma do 9º Ano'],
  adultos: ['Pais da Escola', 'Firma do Seu Zé', 'Veteranos do Bairro', 'Turma do Escritório'],
  amigos: ['Amigos da Esquina', 'Resenha de Quinta', 'Pelada dos Amigos', 'Os Parças'],
  escolinha: ['Escolinha Pé de Ouro', 'Escolinha Bola Cheia', 'Projeto Craque do Futuro'],
  amador: ['União da Vila FC', 'Atlético Jardim', 'Estrela do Norte EC', 'Real Bairro FC'],
};

export const SHIRTS = ['#e64b3c', '#2f7de1', '#f4d03f', '#27ae60', '#ffffff', '#8e44ad', '#f39c12', '#1abc9c', '#e84393', '#34495e'];
export const SKINS = ['#f1c9a5', '#e0ac7e', '#c68a5c', '#8d5a3b', '#6b4128', '#f5d6bc'];
export const HAIRS = ['#2b1d14', '#4a3020', '#111111', '#8a5a2b', '#d9b25f', '#5b3a29'];
// Cidades (filiais). Só a cidade aberta é simulada; as outras rendem pelo administrador.
export const CITIES = {
  palmeiras: { name: 'Bairro das Palmeiras', icon: '🏘️', theme: 'bairro', cost: 0, rep: 0, desc: 'Onde tudo começou.' },
  litoral: { name: 'Vila do Litoral', icon: '🏖️', theme: 'praia', cost: 60000, rep: 60, desc: 'Cidade de praia: campos de areia, turistas e calor o ano todo.' },
  serra: { name: 'Serra Azul', icon: '⛰️', theme: 'serra', cost: 90000, rep: 70, desc: 'Cidade fria na serra, cercada de pinheiros, com torcida apaixonada.' },
};
export const CITY_KEYS = ['lots', 'items', 'bookings', 'recurring', 'sponsors', 'tournaments', 'generatedDay', 'weather'];
export const CLUB_COLORS = ['#2f7a4b', '#c0392b', '#2f6fb5', '#111111', '#ffffff', '#f4d03f', '#8e44ad', '#f39c12', '#1abc9c', '#7f1d1d', '#0d3b66', '#e84393'];
export const CASUAL = ['#9bb7d4', '#d9c3a5', '#c0392b', '#7f8c8d', '#f5e6ca', '#6c5ce7', '#55efc4', '#fab1a0'];

export const LEDGER_LABELS = {
  rent: 'Aluguel dos campos', food: 'Lanches e bebidas', sponsor: 'Patrocínios', sale: 'Venda de terrenos', licenses: 'Prefeitura (alvarás e obras)', socios: 'Sócio-torcedor', partners: 'Parcerias', awards: 'Prêmios recebidos', offline: 'Enquanto você esteve fora', invest: 'Investimentos', marketing: 'Marketing', realty: 'Imóveis', bar: 'Bar do clube', missions: 'Missões', fines: 'Multas', tv: 'Direitos de TV', team: 'Salários do time', league: 'Premiação da liga', transfer: 'Venda de jogadores', signing: 'Contratações', othercity: 'Outras cidades (administrador)', city: 'Abertura de filial', school: 'Escolinha do clube', tournament: 'Inscrições e taxas', tickets: 'Ingressos', prize: 'Prêmios', events: 'Organização de eventos', parking: 'Estacionamento', store: 'Loja do clube', bigrent: 'Aluguel da arena', gym: 'Academia', staff: 'Funcionários', repair: 'Reforma do gramado', street: 'Ambulantes (taxa de ponto)', kiosk: 'Quiosques', stock: 'Compra de bebidas', renovation: 'Reforma geral', telao: 'Telão da Seleção', flanelinha: 'Flanelinha', escola: 'Mensalidades da escolinha', upkeep: 'Manutenção (lâmpadas, rede, pintura)', churras: 'Churrasco na área de lazer',
  build: 'Construções', land: 'Compra de terrenos', maint: 'Manutenção', energy: 'Energia elétrica',
  water: 'Água', clean: 'Limpeza e decoração',
};

// Patrocinadores: pagam por dia enquanto o contrato durar (placas aparecem no campo)
export const SPONSORS = [
  { id: 'padaria', name: 'Padaria Pão Quente', color: '#d9822b', rep: 0, daily: 35, days: 7 },
  { id: 'mercado', name: 'Mercadinho da Vila', color: '#2f8f5b', rep: 6, daily: 60, days: 7 },
  { id: 'farmacia', name: 'Farmácia Saúde', color: '#2f6fb5', rep: 14, daily: 95, days: 10 },
  { id: 'autopecas', name: 'Auto Peças Turbo', color: '#c0392b', rep: 24, daily: 140, days: 10 },
  { id: 'esportes', name: 'Bola de Ouro Esportes', color: '#e2b23a', rep: 34, daily: 210, days: 14 },
  { id: 'refri', name: 'Gelado Refrigerantes', color: '#7a3fbf', rep: 50, daily: 320, days: 14 },
];
export const MAX_BANNERS = 4;

// Procura base por horário (0..1)
export function hourDemand(h, wd) {
  const weekend = wd >= 5;
  if (h < 7) return 0.05;
  if (h < 9) return 0.25;
  if (h < 12) return weekend ? 0.6 : 0.3;
  if (h < 14) return 0.35;
  if (h < 18) return weekend ? 0.75 : 0.55;
  if (h < 22) return 0.85;
  return 0.35;
}
