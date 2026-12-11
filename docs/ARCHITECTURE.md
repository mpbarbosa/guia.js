# Architecture Overview — Guia Turístico

> **This is an index file.** Detailed architecture documents live in
> [`docs/architecture/`](architecture/).

---

## Quick navigation

| Document | Contents |
|----------|----------|
| [`architecture/ARCHITECTURE.md`](architecture/ARCHITECTURE.md) | Full architecture guide |
| [`architecture/CLASS_DIAGRAM.md`](architecture/CLASS_DIAGRAM.md) | Class relationships |
| [`architecture/MODULES.md`](architecture/MODULES.md) | Module boundaries |
| [`architecture/WEB_GEOCODING_MANAGER.md`](architecture/WEB_GEOCODING_MANAGER.md) | Core coordinator |
| [`architecture/ARCHITECTURE_REFACTOR_ROADMAP.md`](architecture/ARCHITECTURE_REFACTOR_ROADMAP.md) | Phased architecture implementation roadmap |
| [`PROJECT_PURPOSE_AND_ARCHITECTURE.md`](PROJECT_PURPOSE_AND_ARCHITECTURE.md) | Purpose and high-level design |

---

## High-level structure

```
src/
├── main.ts                   # Vue runtime entry point — app creation, router mount
├── app.js                    # Package/legacy entry point — existing SPA bootstrap pipeline
├── views/                    # View controllers (HomeViewController, ConverterViewController)
├── core/                     # Position management, GeoPosition value object
├── services/                 # API integrations (ReverseGeocoder, GeolocationService)
├── coordination/             # WebGeocodingManager, ServiceCoordinator
├── data/                     # Address extraction, caching, standardisation
├── html/                     # UI displayers (HTMLPositionDisplayer, etc.)
├── speech/                   # Speech synthesis (SpeechSynthesisManager, VoiceLoader, etc.)
├── timing/                   # Chronometer — performance and elapsed-time tracking
├── utils/                    # TimerManager, button-status utilities
├── config/                   # Application constants, route configuration
└── status/                   # SingletonStatusManager
```

### Key architectural patterns

- **MVC**: `Extractor → Validator → Formatter → Displayer` pipeline for address data
- **Observer**: Address change events propagate through `AddressChangeDetector` callbacks
- **Facade**: `HtmlSpeechSynthesisDisplayer` composes `HtmlSpeechControls`, `AddressSpeechObserver`, `SpeechTextBuilder`
- **Singleton**: `PositionManager`, `SingletonStatusManager`, `TimerManager`
- **Composition**: `SpeechSynthesisManager` composes `VoiceLoader`, `VoiceSelector`, `SpeechConfiguration`, `SpeechQueue`

### UI shell and layout

Two front-ends coexist (see `CLAUDE.md` → *Coexistence model*): the Vue 3 app
mounted on `#app` and the legacy hash-router controllers on `#app-content`.
The Vue shell in `src/App.vue` is laid out as:

```
#app
└── div.h-screen (flex column)
    ├── AppBar            sticky top bar; inline nav links at ≥1024px
    ├── div.app-scroll    the only scroll container
    │   ├── main          RouterView — max-w-7xl container,
    │   │                 or full-bleed h-full on the `map` route
    │   └── AppFooter     sibling of <main> (page contentinfo landmark);
    │                     adopts the legacy footer.app-footer on mount
    └── BottomNav         phones/tablets only (<1024px)
```

- Navigation entries live in `src/components/navItems.ts` and feed both
  `AppBar` and `BottomNav`.
- Route changes reset `div.app-scroll`'s scroll position.
- Theme tokens and template utilities are in `src/styles/md3-theme.css`;
  `src/styles/theme-overrides.css` (last stylesheet) bridges the legacy CSS.
  Details: [`MD3_MIGRATION.md` → Post-migration](MD3_MIGRATION.md#post-migration--dark-glass-layout).

See [`architecture/ARCHITECTURE.md`](architecture/ARCHITECTURE.md) for the
complete deep-dive with component interactions and data flow diagrams.
