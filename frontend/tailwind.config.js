/** @type {import('tailwindcss').Config} */
module.exports = {
  // La app es de TEMA ÚNICO (claro): no hay conmutador de tema.
  // Se fija el selector 'class' en '.dark-theme' para que ninguna variante
  // `dark:` se active por prefers-color-scheme.
  darkMode: ['class', '.dark-theme'],
  content: ['./src/**/*.{html,ts}'],
  theme: {
    extend: {
      colors: {
        // ---- Tokens semánticos respaldados por CSS variables (styles.css) ----
        // Todos admiten modificadores de opacidad: bg-bg-main/50, border-border/60, …
        'bg-main': 'rgb(var(--color-bg-main) / <alpha-value>)',
        'bg-surface': 'rgb(var(--color-bg-surface) / <alpha-value>)',
        'brand-primary': 'rgb(var(--color-primary) / <alpha-value>)',
        'text-main': 'rgb(var(--color-text-main) / <alpha-value>)',
        border: 'rgb(var(--color-border) / <alpha-value>)',
        card: 'rgb(var(--color-bg-surface) / <alpha-value>)',
        muted: 'rgb(var(--color-text-muted) / <alpha-value>)',
        subtle: 'rgb(var(--color-text-secondary) / <alpha-value>)',

        // ---- Escala de marca (cyan) — acciones principales y acentos ----
        brand: {
          50: '#ecfeff',
          100: '#cffafe',
          200: '#a5f3fc',
          300: '#67e8f9',
          400: '#22d3ee',
          500: '#06b6d4',
          600: '#0891b2',
          700: '#0e7490',
          800: '#155e75',
          900: '#164e63',
          // Alias usados por header/sidebar/botones.
          mark: '#0891b2',
          markDark: '#155e75',
        },

        // ---- Estados (tokens semánticos sobre la paleta estándar) ----
        primary: { DEFAULT: 'rgb(var(--color-primary) / <alpha-value>)' },
        secondary: { DEFAULT: '#06b6d4' },
        success: { DEFAULT: '#34d399' }, // emerald-400
        error: { DEFAULT: '#f87171' }, // red-400
        warning: { DEFAULT: '#fbbf24' }, // amber-400
        info: { DEFAULT: '#60a5fa' }, // blue-400
        'text-light': { DEFAULT: '#ffffff' },

        // Superficies: en tema oscuro resuelven a slate-800 / slate-750 y
        // admiten opacidad (bg-surface-darker/55) sin overrides por clase.
        surface: {
          dark: 'rgb(var(--color-surface-muted) / <alpha-value>)',
          darker: 'rgb(var(--color-surface-muted) / <alpha-value>)',
          elevated: 'rgb(var(--color-surface-elevated) / <alpha-value>)',
        },

        // ---- Alias legacy usados por plantillas existentes ----
        cyan: {
          accent: '#22d3ee',
          dot: '#22d3ee',
        },
        emerald: {
          status: '#34d399',
        },
        slate: {
          350: '#cbd5e1',
          400: '#94a3b8',
          450: '#64748b',
          500: '#475569',
        },
      },
      screens: {
        xs: '480px',
      },
      spacing: {
        300: '300px',
      },

      // ---- Extensiones del sistema de diseño (absorben magic numbers) ----
      maxWidth: {
        page: '1400px', // contenedor de páginas (dashboard)
        content: '1200px', // contenedor estándar de módulos
        copy: '55ch', // párrafos descriptivos
        prose: '65ch', // prosa larga
        form: '860px', // formulario de recepción (servicios)
        note: '220px', // notas truncadas en celdas de tabla (deudas)
        'cell-xs': '200px', // concepto/notas cortas en celdas (caja)
        'cell-sm': '240px', // líneas de venta
        'cell-md': '256px', // descripciones de producto
      },
      minWidth: {
        table: '900px',
        'table-md': '760px',
        'table-sm': '700px',
      },
      minHeight: {
        panel: '300px', // paneles de estado vacíos (settings)
      },
      maxHeight: {
        modal: '90vh',
      },
      boxShadow: {
        card: '0 12px 30px rgb(0 0 0 / 0.55)',
        'brand-glow': '0 10px 22px rgb(34 211 238 / 0.28)',
      },
      fontSize: {
        '2xs': '0.6875rem', // 11px — etiquetas de detalle
        '3xs': '0.625rem', // 10px — micro-etiquetas
      },
      width: {
        currency: '88px', // selector de moneda en formularios
        actions: '130px', // selector de acciones de fila
        // ---- Anchos de columna de la tabla de servicios (table-fixed) ----
        'col-estado': '8%',
        'col-tecnico': '9%',
        'col-estimado': '10%',
        'col-orden': '12%',
        'col-equipo': '13%',
        'col-cliente': '15%',
        'col-falla': '15%',
        'col-acciones': '18%',
      },
      gridTemplateColumns: {
        'venta-linea': '1fr 70px 90px auto', // línea del formulario de venta
      },
      zIndex: {
        modal: '50',
        overlay: '100', // notificaciones por encima de modales
      },
    },
  },
  plugins: [],
};
