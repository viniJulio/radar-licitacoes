// Nichos prontos: termos que o objeto da compra costuma trazer.
// "radical*" casa qualquer palavra que comece com o radical; sem asterisco casa a palavra inteira (com plural).
// Tudo sem acento e sem maiúscula. São pontos de partida: o ajuste por cliente (termos próprios,
// UFs, faixa de valor) é o produto. A calibragem abaixo veio de conferir amostras reais do PNCP.

export const NICHOS = {
  alimentos: {
    nome: 'Alimentos e merenda escolar',
    include: ['generos alimenticios', 'genero alimenticio', 'alimentacao escolar', 'merenda*', 'hortifruti*', 'carne', 'carnes',
      'frango', 'pao', 'paes', 'leite', 'cesta basica', 'refeicoes', 'refeicao', 'marmita', 'marmitex', 'lanches', 'coffee break',
      'alimentos pereciveis', 'alimentos nao pereciveis', 'agricultura familiar', 'pnae'],
    exclude: ['alimentacao animal', 'racao', 'hospedagem', 'obra de engenharia'],
  },
  limpeza: {
    nome: 'Limpeza, higiene e descartáveis',
    include: ['material de limpeza', 'materiais de limpeza', 'produtos de limpeza', 'higiene', 'saneante*', 'desinfetante*',
      'detergente*', 'papel higienico', 'papel toalha', 'descartaveis', 'copo descartavel', 'saco de lixo', 'sabonete*', 'alcool em gel'],
    exclude: ['limpeza urbana', 'conservacao predial', 'lavagem de veiculos', 'glicosimetro*', 'medicamento*'],
  },
  escritorio: {
    nome: 'Material de escritório e papelaria',
    include: ['material de expediente', 'material de escritorio', 'papelaria', 'papel a4', 'papel sulfite', 'caneta*',
      'toner*', 'cartucho*', 'envelope*'],
    exclude: [],
  },
  ti: {
    nome: 'Informática e TI',
    include: ['computador', 'computadores', 'notebook*', 'impressora*', 'microcomputador*', 'informatica', 'equipamentos de ti',
      'tecnologia da informacao', 'switch', 'roteador*', 'nobreak*', 'periferico*', 'monitor led', 'monitores led', 'monitor lcd', 'suprimentos de informatica'],
    exclude: ['mesa para computador', 'mesas para computador', 'monitoramento', 'laboratorio de informatica', 'transporte escolar', 'leiloeiro*'],
  },
  saude: {
    nome: 'Material médico-hospitalar e medicamentos',
    include: ['medicamento*', 'material medico', 'material hospitalar', 'insumos hospitalares', 'insumos medicos',
      'luva* de procedimento', 'seringa*', 'agulha*', 'equipamentos medicos', 'equipamentos hospitalares', 'odontologic*',
      'reagente*', 'fralda*', 'oxigenio medicinal'],
    exclude: [],
  },
  combustivel: {
    nome: 'Combustíveis e lubrificantes',
    include: ['combustivel', 'combustiveis', 'gasolina', 'diesel', 'etanol', 'lubrificante*', 'gas glp', 'gas de cozinha'],
    exclude: [],
  },
  veiculos: {
    nome: 'Peças, pneus e manutenção de veículos',
    include: ['pecas automotivas', 'pecas para veiculos', 'pneu', 'pneus', 'pneumatico*', 'manutencao de veiculos', 'manutencao veicular',
      'oficina mecanica', 'locacao de veiculos', 'ambulancia*'],
    exclude: [],
  },
  obras: {
    nome: 'Obras, reformas e engenharia',
    include: ['obra', 'obras', 'reforma*', 'construcao', 'pavimentacao', 'recapeamento', 'drenagem', 'engenharia',
      'manutencao predial', 'material de construcao', 'calcamento', 'asfalt*'],
    exclude: ['mao de obra', 'materia* hidraulic*'],
  },
  uniformes: {
    nome: 'Uniformes, EPIs e vestuário',
    include: ['uniforme*', 'epi', 'equipamento de protecao individual', 'vestuario', 'camiseta*', 'calcado*', 'bota', 'botas',
      'fardamento*', 'jaleco*'],
    exclude: [],
  },
  mobiliario: {
    nome: 'Mobiliário e equipamentos',
    include: ['mobiliario', 'moveis de escritorio', 'moveis escolares', 'moveis planejados', 'cadeira*', 'mesa', 'mesas', 'armario*', 'estante*', 'ar condicionado',
      'bebedouro*', 'geladeira*', 'refrigerador*', 'eletrodomestico*', 'ventilador*'],
    exclude: ['microcomputador*', 'veiculo', 'uniforme*', 'leiloeiro', 'mesa de som', 'mao de obra', 'credenciamento', 'horas maquina', 'hotelaria', 'cadeira de rodas', 'computadores de mesa', 'manutencao corretiva', 'manutencao preventiva', 'infraestrutura'],
  },
  eventos: {
    nome: 'Eventos, gráfica e comunicação visual',
    include: ['evento', 'eventos', 'grafica', 'servicos graficos', 'impressao grafica', 'banner*', 'brinde*', 'sonorizacao',
      'palco', 'trio eletrico', 'comunicacao visual', 'trofeu*', 'medalha*', 'material grafico'],
    exclude: ['plataforma integrada de gestao de eventos', 'ciberseguranca'],
  },
};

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
