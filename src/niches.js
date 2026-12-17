import { compileFilter, matchBid } from './match.js';

// Áreas (antes chamadas de nichos): termos que o objeto da compra costuma trazer.
// "radical*" casa qualquer palavra que comece com o radical; sem asterisco casa a palavra inteira (com plural).
// Tudo sem acento e sem maiúscula. São pontos de partida: o ajuste por cliente (termos próprios,
// UFs, faixa de valor) é o produto. A calibragem abaixo veio de conferir amostras reais do PNCP.

export const NICHOS = {
  alimentos: {
    nome: 'Alimentos e merenda escolar',
    curto: 'Alimentos',
    include: ['generos alimenticios', 'genero alimenticio', 'alimentacao escolar', 'merenda*', 'hortifruti*', 'carne', 'carnes',
      'frango', 'pao', 'paes', 'leite', 'cesta basica', 'cestas basicas', 'refeicoes', 'refeicao', 'marmita', 'marmitex', 'lanches', 'coffee break',
      'alimentos pereciveis', 'alimentos nao pereciveis', 'agricultura familiar', 'pnae', 'padaria', 'confeitaria', 'panificacao', 'agua mineral'],
    exclude: ['alimentacao animal', 'racao', 'hospedagem', 'obra de engenharia'],
  },
  limpeza: {
    nome: 'Limpeza, higiene e descartáveis',
    curto: 'Limpeza e higiene',
    include: ['material de limpeza', 'materiais de limpeza', 'produtos de limpeza', 'higiene', 'saneante*', 'desinfetante*',
      'detergente*', 'papel higienico', 'papel toalha', 'descartaveis', 'copo descartavel', 'saco de lixo', 'sabonete*', 'alcool em gel', 'materiais de higiene', 'produtos de higiene'],
    exclude: ['limpeza urbana', 'conservacao predial', 'lavagem de veiculos', 'glicosimetro*', 'medicamento*'],
  },
  escritorio: {
    nome: 'Material de escritório e papelaria',
    curto: 'Escritório',
    include: ['material de expediente', 'materiais de expediente', 'material de escritorio', 'materiais de escritorio', 'papelaria', 'papel a4', 'papel sulfite', 'caneta*',
      'toner*', 'cartucho*', 'envelope*'],
    exclude: [],
  },
  ti: {
    nome: 'Informática, software e telecom',
    curto: 'TI e telecom',
    include: ['computador', 'computadores', 'notebook*', 'impressora*', 'microcomputador*', 'informatica', 'equipamentos de ti',
      'tecnologia da informacao', 'switch', 'roteador*', 'nobreak*', 'periferico*', 'monitor led', 'monitores led', 'monitor lcd', 'suprimentos de informatica',
      'software', 'sistema de gestao', 'licenciamento', 'solucao tecnologica', 'internet', 'telefonia', 'fibra optica', 'telecomunicac*',
      'google workspace', 'nuvem', 'cftv', 'videomonitoramento', 'cameras', 'cabeamento estruturado', 'tic', 'firewall', 'licencas', 'subscricao de licencas'],
    exclude: ['mesa para computador', 'mesas para computador', 'monitoramento', 'laboratorio de informatica', 'transporte escolar', 'leiloeiro*'],
  },
  saude: {
    nome: 'Saúde: medicamentos, materiais e equipamentos',
    curto: 'Saúde',
    include: ['medicamento*', 'material medico', 'material hospitalar', 'insumos hospitalares', 'insumos medicos',
      'luva* de procedimento', 'seringa*', 'agulha*', 'equipamentos medicos', 'equipamentos hospitalares', 'odontologic*',
      'reagente*', 'fralda*', 'oxigenio medicinal', 'materiais hospitalares', 'hospitalar', 'hospitalares', 'laboratorio', 'laboratoriais', 'exames', 'ultrassom', 'cardiotocografo',
      'esterilizacao', 'medicina do trabalho', 'consultas medicas', 'clinica*', 'suplemento alimentar', 'suplementos alimentares', 'oficinas terapeuticas', 'assistencia a saude'],
    exclude: [],
  },
  combustivel: {
    nome: 'Combustíveis e lubrificantes',
    curto: 'Combustíveis',
    include: ['combustivel', 'combustiveis', 'gasolina', 'diesel', 'etanol', 'lubrificante*', 'gas glp', 'gas de cozinha'],
    exclude: [],
  },
  veiculos: {
    nome: 'Veículos, máquinas e transporte',
    curto: 'Veículos e máquinas',
    include: ['pecas automotivas', 'pecas para veiculos', 'pneu', 'pneus', 'pneumatico*', 'manutencao de veiculos', 'manutencao veicular',
      'oficina mecanica', 'locacao de veiculos', 'ambulancia*', 'funilaria', 'caminhao', 'caminhoes', 'onibus', 'van', 'veiculo automotor',
      'veiculos automotores', 'transporte escolar', 'transporte de pacientes', 'maquina pesada', 'maquinas pesadas', 'lavagem de veiculos', 'retroescavadeira*', 'trator*', 'motoniveladora*'],
    exclude: [],
  },
  obras: {
    nome: 'Obras, engenharia e materiais de construção',
    curto: 'Obras',
    include: ['obra', 'obras', 'reforma*', 'construcao', 'pavimentacao', 'recapeamento', 'drenagem', 'engenharia',
      'material de construcao', 'materiais de construcao', 'calcamento', 'asfalt*', 'brita', 'cimento', 'concreto', 'areia', 'tubos', 'tubulacao',
      'tinta', 'tintas', 'telhas', 'grelhas', 'bocas de lobo', 'piso', 'pisos', 'revestimento*'],
    exclude: ['materia* hidraulic*'],
  },
  uniformes: {
    nome: 'Uniformes, EPIs e vestuário',
    curto: 'Uniformes e EPI',
    include: ['uniforme*', 'epi', 'equipamento de protecao individual', 'vestuario', 'camiseta*', 'calcado*', 'bota', 'botas',
      'fardamento*', 'jaleco*'],
    exclude: [],
  },
  mobiliario: {
    nome: 'Mobiliário e equipamentos',
    curto: 'Mobiliário',
    include: ['mobiliario', 'moveis de escritorio', 'moveis escolares', 'moveis planejados', 'cadeira*', 'mesa', 'mesas', 'armario*', 'estante*', 'ar condicionado',
      'bebedouro*', 'geladeira*', 'refrigerador*', 'eletrodomestico*', 'ventilador*', 'freezer*'],
    exclude: ['microcomputador*', 'veiculo', 'uniforme*', 'leiloeiro', 'mesa de som', 'mao de obra', 'credenciamento', 'horas maquina', 'hotelaria', 'cadeira de rodas', 'computadores de mesa', 'manutencao', 'infraestrutura'],
  },
  eventos: {
    nome: 'Eventos, comunicação e gráfica',
    curto: 'Eventos e comunicação',
    include: ['evento', 'eventos', 'grafica', 'servicos graficos', 'impressao grafica', 'banner*', 'brinde*', 'sonorizacao',
      'palco', 'trio eletrico', 'trios eletricos', 'comunicacao visual', 'trofeu*', 'medalha*', 'material grafico', 'radio', 'emissora*', 'divulgacao',
      'publicidade', 'propaganda', 'carro de som', 'fotografia', 'filmagem', 'shows', 'artistas'],
    exclude: ['plataforma integrada de gestao de eventos', 'ciberseguranca'],
  },
  educacao: {
    nome: 'Educação, material escolar e esporte',
    curto: 'Educação e esporte',
    include: ['material escolar', 'materiais escolares', 'kit escolar', 'kits escolares', 'material didatico', 'material pedagogico', 'materiais pedagogicos',
      'livro', 'livros', 'brinquedo*', 'instrumento musical', 'instrumentos musicais', 'violao*', 'esporte*', 'esportiv*', 'arbitragem'],
    exclude: [],
  },
  ambiente: {
    nome: 'Água, saneamento, meio ambiente e agro',
    curto: 'Água e ambiente',
    include: ['saneamento', 'esgoto', 'esgotamento', 'agua potavel', 'caixa d agua', 'caixas d agua', 'reservatorio*', 'residuos', 'lixeira*',
      'poco artesiano', 'pocos artesianos', 'tratamento de agua', 'sementes', 'agricola*', 'adubo*', 'fertilizante*', 'mudas', 'meio ambiente',
      'arborizacao', 'poda'],
    exclude: [],
  },
  manutencao: {
    nome: 'Manutenção, elétrica e reparos',
    curto: 'Manutenção',
    include: ['manutencao preventiva', 'manutencao corretiva', 'manutencao predial', 'iluminacao publica', 'material eletrico', 'materiais eletricos',
      'luminaria*', 'lampada*', 'serralheria', 'marcenaria', 'pintura', 'instalacao eletrica', 'instalacoes eletricas', 'elevador*', 'gerador*',
      'conserto*', 'reparo*', 'manutencao de equipamentos', 'ar condicionado', 'climatizacao', 'aparelhos de ar'],
    exclude: [],
  },
  servicos: {
    nome: 'Serviços gerais e terceirização',
    curto: 'Serviços gerais',
    include: ['limpeza e conservacao', 'conservacao predial', 'limpeza predial', 'asseio e conservacao', 'vigilancia', 'portaria', 'mao de obra terceirizada',
      'servicos funerarios', 'vale alimentacao', 'vale refeicao', 'cartoes de alimentacao', 'chaveiro', 'revisao de textos', 'traducao',
      'terceirizacao', 'dedetizacao', 'desinsetizacao', 'jardinagem', 'copeiragem', 'recepcionista*', 'servicos continuados', 'dedicacao exclusiva',
      'lavanderia', 'coleta de lixo', 'coleta de residuos', 'rocada'],
    exclude: [],
  },
};

/** Ordem de prioridade para escolher a área principal de uma compra (a mais específica primeiro). */
export const ORDEM = ['combustivel', 'alimentos', 'uniformes', 'ti', 'saude', 'veiculos', 'mobiliario', 'escritorio', 'limpeza',
  'eventos', 'ambiente', 'obras', 'educacao', 'manutencao', 'servicos'];
export const AREAS = NICHOS;
export const OUTROS = { chave: 'outros', nome: 'Outros objetos', curto: 'Outros objetos' };

export function filtroDoNicho(chave, extra = {}) {
  const n = NICHOS[chave];
  if (!n) throw new Error(`Nicho desconhecido: ${chave}. Opções: ${Object.keys(NICHOS).join(', ')}`);
  return {
    include: [...n.include, ...(extra.include ?? [])],
    exclude: [...n.exclude, ...(extra.exclude ?? [])],
    ufs: extra.ufs ?? [],
    minValor: extra.minValor ?? null,
    maxValor: extra.maxValor ?? null,
    modalidades: extra.modalidades ?? [],
    semValor: extra.semValor,
  };
}

const compilados = new Map();

/** Área principal (a primeira da ORDEM que casa) e todas as que casam. Sem nenhuma: "outros". */
export function classificar(bid) {
  const areas = [];
  for (const k of ORDEM) {
    let cf = compilados.get(k);
    if (!cf) { cf = compileFilter({ include: NICHOS[k].include, exclude: NICHOS[k].exclude }); compilados.set(k, cf); }
    if (matchBid(bid, cf).ok) areas.push(k);
  }
  return { area: areas[0] ?? OUTROS.chave, areas };
}

export function nomeDaArea(chave) { return NICHOS[chave]?.nome ?? OUTROS.nome; }
