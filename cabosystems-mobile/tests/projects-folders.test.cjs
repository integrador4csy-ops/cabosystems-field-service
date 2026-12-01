const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const Renderer = require('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const projects = [
  { id: 'a1', villa: '208', unidad: '208', desarrollo: 'Chileno Bay', cliente: 'BERGE', numero_proyecto: 'P#23212', latitud: 1, longitud: 2 },
  { id: 'a2', villa: 'EV03', unidad: 'EV03', desarrollo: 'Chileno Bay', cliente: 'SIEGEL', numero_proyecto: '', latitud: null, longitud: null },
  { id: 'b1', villa: 'Casa 4', unidad: 'Casa 4', desarrollo: 'El Dorado', cliente: 'Ruiz', numero_proyecto: 'P#1', latitud: null, longitud: null },
];

function fixture(overrides = {}) {
  const state = { projects, loading: false, ...overrides };
  const navigations = [];
  const reanimated = {
    __esModule: true,
    default: { View: 'AnimatedView', Text: 'AnimatedText' },
    Easing: { out: value => value, cubic: 'cubic' },
    useSharedValue(initial) {
      const ref = React.useRef();
      if (!ref.current) ref.current = { value: initial };
      return ref.current;
    },
    useAnimatedStyle(factory) {
      const ref = React.useRef(factory);
      ref.current = factory;
      return React.useMemo(() => new Proxy({}, { get: (_, key) => ref.current()[key] }), []);
    },
    withTiming: target => target,
  };
  const exports = {};
  const source = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '../app/(tabs)/schedule.tsx'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }
  ).outputText;
  vm.runInNewContext(source, {
    exports,
    Math,
    require: name => {
      if (name === 'react' || name === 'react/jsx-runtime') return require(name);
      if (name === 'react-native') {
        return {
          View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView',
          TextInput: 'TextInput', ActivityIndicator: 'ActivityIndicator', RefreshControl: 'RefreshControl',
          StyleSheet: { create: value => value, absoluteFill: {} },
        };
      }
      if (name === 'react-native-reanimated') return reanimated;
      if (name === 'expo-router') return { useRouter: () => ({ push: value => navigations.push(value) }) };
      if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) };
      if (name === 'lucide-react-native') return new Proxy({}, { get: () => () => null });
      if (name === '@/components/HeaderCaboSystems') return { HeaderCaboSystems: () => null, useHeaderHeight: () => 0 };
      if (name === '@/constants/Theme') return {
        Colors: { primary: '#f78c26', brandSlate: '#343e48', text: '#000000', textSecondary: '#343e48', textDisabled: '#343e48' },
        Spacing: { sm: 8, md: 16, lg: 24 },
        BorderRadius: { sm: 8, md: 12, lg: 16 },
      };
      if (name === '@/constants/NavigationLayout') return { BOTTOM_BAR_HEIGHT: 72, BOTTOM_BAR_MIN_INSET: 12 };
      if (name === '@/lib/projects') return {
        useProjects: () => ({ projects: state.projects, loading: state.loading, refreshProjects: async () => {} }),
      };
      if (name === '@/lib/i18n') return { useTranslation: () => ({ t: key => key }) };
      throw Error(name);
    },
  });
  return { ...exports, state, navigations };
}

async function renderScreen(api) {
  let renderer;
  await React.act(async () => {
    renderer = Renderer.create(React.createElement(api.default));
  });
  return renderer;
}

const header = (renderer, title) => renderer.root.findAll(node =>
  node.type === 'Pressable' && node.props.accessibilityLabel === title && node.props.accessibilityState
)[0];

const villaRows = (renderer, label) => renderer.root.findAll(node =>
  node.type === 'Pressable' && node.props.accessibilityLabel === label
);

test('villas live inside collapsible folders named after each development', async () => {
  const api = fixture();
  const renderer = await renderScreen(api);
  try {
    // Cerradas por defecto: se ve el desarrollo y un adelanto, no las villas.
    const chileno = header(renderer, 'Chileno Bay');
    assert.equal(chileno.props.accessibilityState.expanded, false);
    assert.equal(villaRows(renderer, '208').length, 0);
    assert.ok(renderer.root.findAll(node =>
      node.type === 'Text' && node.children.join('') === '208 · EV03'
    ).length > 0, 'la carpeta cerrada muestra las villas que contiene');

    await React.act(async () => chileno.props.onPress());
    assert.equal(header(renderer, 'Chileno Bay').props.accessibilityState.expanded, true);
    assert.equal(villaRows(renderer, '208').length, 1);
    assert.equal(villaRows(renderer, 'EV03').length, 1);
    // La otra carpeta sigue cerrada.
    assert.equal(villaRows(renderer, 'Casa 4').length, 0);

    await React.act(async () => header(renderer, 'Chileno Bay').props.onPress());
    assert.equal(villaRows(renderer, '208').length, 0);
  } finally {
    await React.act(async () => renderer.unmount());
  }
});

test('opening a villa inside the folder navigates to its project', async () => {
  const api = fixture();
  const renderer = await renderScreen(api);
  try {
    await React.act(async () => header(renderer, 'Chileno Bay').props.onPress());
    await React.act(async () => villaRows(renderer, 'EV03')[0].props.onPress());
    assert.equal(api.navigations.length, 1);
    assert.equal(api.navigations[0].pathname, '/project/[id]');
    assert.equal(api.navigations[0].params.id, 'a2');
  } finally {
    await React.act(async () => renderer.unmount());
  }
});

test('searching opens the folders that contain matches', async () => {
  const api = fixture();
  const renderer = await renderScreen(api);
  try {
    const input = renderer.root.find(node => node.type === 'TextInput');
    await React.act(async () => input.props.onChangeText('dorado'));
    // Solo queda El Dorado y se muestra abierto sin tocar la carpeta.
    assert.equal(header(renderer, 'Chileno Bay'), undefined);
    assert.equal(header(renderer, 'El Dorado').props.accessibilityState.expanded, true);
    assert.equal(villaRows(renderer, 'Casa 4').length, 1);
  } finally {
    await React.act(async () => renderer.unmount());
  }
});
