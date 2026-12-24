# AccountsKit --- Complete Design System

**Document type:** Product Design System and UI Specification\
**Product:** AccountsKit\
**Design direction:** Apple-inspired, premium, calm, precise, and
trustworthy\
**Status:** Shared visual source of truth for website, customer app, and
admin app

------------------------------------------------------------------------

## 1. Design Vision

AccountsKit should feel like a thoughtfully crafted Apple-inspired
business product: quiet confidence, clear hierarchy, precise spacing,
restrained color, excellent typography, and smooth purposeful
interaction.

This is not an imitation of Apple's proprietary interfaces. It is an
original AccountsKit design system informed by the clarity and restraint
associated with Apple's product design.

The interface must prioritize financial comprehension and operational
confidence over decoration.

### Design principles

1.  **Clarity first:** users should understand the current context and
    next action quickly.
2.  **Content over chrome:** financial information and tasks take
    priority over decorative UI.
3.  **One visual priority:** each screen has a clear primary action or
    focal point.
4.  **Consistency:** shared components behave and look the same across
    surfaces.
5.  **Restraint:** use color, shadow, animation, and emphasis sparingly.
6.  **Feedback:** every meaningful action has a clear response.
7.  **Accessibility:** motion, color, and interaction must remain
    inclusive.
8.  **Trust:** financial values, statuses, and permissions must be
    unambiguous.

## 2. Brand Color System

The initial AccountsKit palette is based on the supplied reference
design system. The reference's GHOR-specific identity is not part of
AccountsKit; use the reusable palette and component principles.

### 2.1 Brand and primary

  Token                Hex         Purpose
  -------------------- ----------- ---------------------------------------
  `primary`            `#2563EB`   Primary actions, active states, links
  `primary-pressed`    `#1D4ED8`   Pressed/active interaction
  `primary-light`      `#EFF6FF`   Selected surfaces and subtle emphasis
  `primary-disabled`   `#BFDBFE`   Disabled primary action
  `on-primary`         `#FFFFFF`   Text/icons on primary

Blue is the principal interactive accent. Do not use it for every
decorative element.

### 2.2 Text

  Token          Hex         Purpose
  -------------- ----------- --------------------------------------
  `ink`          `#0F172A`   Main headings and high-priority text
  `body`         `#1E293B`   Body copy
  `muted`        `#64748B`   Secondary information
  `muted-soft`   `#94A3B8`   Placeholder and tertiary metadata

### 2.3 Borders

  Token             Hex         Purpose
  ----------------- ----------- -------------------------
  `hairline`        `#E2E8F0`   Standard border/divider
  `hairline-soft`   `#F1F5F9`   Subtle separators

### 2.4 Surfaces

  Token              Hex                     Purpose
  ------------------ ----------------------- ------------------------
  `canvas`           `#FFFFFF`               Main page background
  `surface`          `#F8FAFC`               Secondary background
  `surface-card`     `#FFFFFF`               Cards
  `surface-sunken`   `#F1F5F9`               Recessed areas
  `surface-dark`     `#0F172A`               Dark contrast surfaces
  `on-dark`          `#FFFFFF`               Text on dark surfaces
  `scrim`            `rgba(15,23,42,0.55)`   Modal backdrop

### 2.5 Status colors

  Token                   Hex         Purpose
  ----------------------- ----------- ----------------------------
  `success`               `#22C55E`   Success indicator
  `success-deep`          `#15803D`   Success text
  `success-pale`          `#DCFCE7`   Success background
  `warning`               `#F59E0B`   Warning indicator
  `warning-deep`          `#B45309`   Warning text
  `warning-pale`          `#FEF3C7`   Warning background
  `destructive`           `#EF4444`   Error/destructive action
  `destructive-pressed`   `#DC2626`   Pressed destructive action
  `destructive-pale`      `#FEE2E2`   Error background
  `focus-ring`            `#93C5FD`   Keyboard focus

Status color must always be paired with text, iconography, or another
non-color cue. Never rely on color alone.

## 3. Semantic Token Implementation

Create a single shared source of truth. Suggested structure:

``` text
packages/design-tokens/
  src/
    colors.ts
    typography.ts
    spacing.ts
    radius.ts
    shadows.ts
    motion.ts
    index.ts
```

Expose tokens as CSS variables and typed constants where appropriate.

Example:

``` css
:root {
  --ak-primary: #2563EB;
  --ak-primary-pressed: #1D4ED8;
  --ak-primary-light: #EFF6FF;
  --ak-ink: #0F172A;
  --ak-body: #1E293B;
  --ak-muted: #64748B;
  --ak-hairline: #E2E8F0;
  --ak-canvas: #FFFFFF;
  --ak-surface: #F8FAFC;
  --ak-success: #22C55E;
  --ak-warning: #F59E0B;
  --ak-destructive: #EF4444;
}
```

Website, customer app, and admin app must consume the shared tokens. Do
not hand-maintain three palettes.

## 4. Typography

### 4.1 Font stack

Use the native system font stack:

``` css
font-family:
  -apple-system,
  BlinkMacSystemFont,
  "SF Pro Display",
  "SF Pro Text",
  "Segoe UI",
  Roboto,
  Helvetica,
  Arial,
  sans-serif;
```

Use native SF system typography where available. Do not redistribute
proprietary font files without the necessary rights. Do not add
decorative web fonts that conflict with the system.

### 4.2 Type scale

  Style                    Size   Weight   Line height Usage
  ---------------------- ------ -------- ------------- --------------------------
  Marketing hero           72px      700          1.05 Large landing hero
  Marketing section        48px      700           1.1 Major marketing sections
  Heading XL               30px      700           1.2 Page title
  Heading LG               22px      600          1.25 Section title
  Heading MD               18px      600           1.3 Card/subsection title
  Price/metric display     32px      700          1.15 Key financial figure
  Body MD                  16px      400           1.5 Main body
  Body strong              16px      600           1.5 Emphasized body
  Body SM                  14px      400          1.45 Supporting copy
  Body SM strong           14px      600          1.45 Dense labels
  Caption                  12px      400           1.4 Metadata
  Caption strong           12px      700           1.3 Compact status labels
  Button MD                16px      700             1 Primary button
  Button SM                13px      700             1 Compact action

Use responsive clamps for marketing headings. In application screens,
keep headings modest and readable. Avoid too many bold weights.

### 4.3 Financial numbers

-   Use tabular numerals for aligned values.
-   Keep currency symbols and decimal precision consistent.
-   Use locale-aware formatting, including Indian digit grouping where
    applicable.
-   Distinguish actual values from estimates, forecasts, and pending
    values.
-   Do not animate a financial value in a way that could imply a
    different amount.

## 5. Spacing

  Token         Value
  ----------- -------
  `xxs`           4px
  `xs`            8px
  `sm`           12px
  `md`           16px
  `lg`           24px
  `xl`           32px
  `xxl`          48px
  `section`      64px

Use consistent page gutters and content widths. Dense data views may use
tighter internal spacing, but should remain readable.

## 6. Shape and Radius

  Token       Value Usage
  -------- -------- ----------------------------
  `none`        0px Rare structural edge
  `sm`         12px Inputs, compact controls
  `md`         16px Cards and feature surfaces
  `lg`         24px Modals and sheets
  `full`     9999px Buttons, pills, chips

Do not invent additional radius tiers.

## 7. Elevation and Borders

-   Default surfaces are flat.
-   Cards may use one subtle ambient shadow tier.
-   Modals and sheets may use stronger elevation over a scrim.
-   Buttons and chips do not cast shadows.
-   Prefer a hairline border over a visible shadow for data-heavy
    surfaces.
-   Avoid stacked borders and heavy outlines.
-   Do not use zebra-striped data tables by default.

Suggested subtle card shadow:

``` css
box-shadow: 0 2px 12px rgba(15, 23, 42, 0.04);
```

## 8. Iconography

### 8.1 Icon family

Use one consistent icon family across the product. Lucide is a suitable
default for static interface icons.

Rules:

-   Use consistent stroke width, typically 1.75--2px.
-   Prefer simple, recognizable symbols.
-   Use 16px icons for compact controls.
-   Use 18--20px icons for standard navigation/actions.
-   Use 24px icons for larger feature or empty states.
-   Align icons optically with adjacent text.
-   Do not mix filled, outlined, and multicolor icon families without a
    clear semantic reason.
-   Avoid emoji as primary UI icons.
-   Use labels with unfamiliar or high-impact icons.

### 8.2 Icon color

-   Default: muted or ink.
-   Active: primary blue.
-   Success: success semantic.
-   Warning: warning semantic.
-   Destructive: destructive semantic.
-   Disabled: muted-soft.

Do not color every icon blue.

## 9. Animated Icons and Motion System

Animated icons are an intentional part of AccountsKit's product
identity. Use them to communicate state, provide feedback, and make
transitions feel refined.

### 9.1 Where animated icons should be used

Use purposeful animation for:

-   Navigation selection.
-   Tool launch and loading.
-   Syncing and refreshing.
-   Upload/download progress.
-   Success confirmation.
-   Error and warning feedback.
-   Notifications.
-   Search interaction.
-   Expand/collapse.
-   Empty-state guidance.
-   Connection and integration status.

Do not animate every icon. Static icons should remain the default when
no motion adds meaning.

### 9.2 Recommended technologies

Use technologies compatible with the actual project stack:

-   Lucide for static icons.
-   A framework-compatible animated icon library for simple icon
    transitions.
-   Lottie for selected lightweight vector animations.
-   Rive for selected interactive or stateful animations.
-   CSS transitions for simple hover, press, and state changes.

Avoid shipping a large animation runtime for a tiny interaction. Prefer
CSS or a lightweight implementation for simple transitions.

### 9.3 Motion tokens

Suggested starting tokens:

  Token          Duration Usage
  ------------ ---------- --------------------------------
  `instant`         100ms Press feedback
  `fast`            150ms Icon/button state
  `normal`          200ms Menus and small transitions
  `moderate`        280ms Drawers and panels
  `slow`            360ms Larger intentional transitions

Use a restrained ease-out curve for entrances and a smooth ease-in-out
curve for state transitions.

Example:

``` css
:root {
  --motion-fast: 150ms;
  --motion-normal: 200ms;
  --motion-moderate: 280ms;
  --motion-ease: cubic-bezier(0.2, 0.8, 0.2, 1);
}
```

### 9.4 Motion behavior

-   Animate only when it improves comprehension or feedback.
-   Avoid perpetual loops except for genuine loading or syncing states.
-   Loading loops must stop when the task ends.
-   Keep interaction feedback quick.
-   Avoid large parallax or dramatic page transitions.
-   Never delay a user action just to finish an animation.
-   Do not animate large tables or financial data unnecessarily.
-   Provide `prefers-reduced-motion` support.
-   Replace motion with immediate state changes when reduced motion is
    enabled.

Example:

``` css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

## 10. Core Components

### 10.1 Primary button

-   Primary blue fill.
-   White text.
-   52px height.
-   14px 24px padding.
-   Full radius.
-   Clear hover, focus, pressed, loading, and disabled states.

### 10.2 Secondary button

-   White fill.
-   Primary text.
-   1px primary border.
-   52px height.
-   Full radius.

### 10.3 Tertiary button

-   Transparent fill.
-   Ink text.
-   No unnecessary border.
-   Used for low-emphasis actions.

### 10.4 Destructive button

-   Destructive red fill.
-   White text.
-   Used for confirmation actions, not casual first-tap actions.

### 10.5 Icon button

-   40px visual circle.
-   Surface fill.
-   Ink or muted icon.
-   Effective hit area at least 44px.
-   Accessible label.

### 10.6 Input

-   White background.
-   12px radius.
-   1px hairline border.
-   52px height.
-   14px 16px padding.
-   Focus: 2px primary border or equivalent visible focus ring.
-   Clear invalid and disabled states.

### 10.7 Search bar

-   Surface background.
-   Full radius.
-   48px height.
-   Search icon.
-   Muted placeholder.
-   Clear action when populated.

### 10.8 Chips and badges

-   Full pill radius.
-   Compact typography.
-   Semantic color.
-   Clear selected/unselected state.
-   Never use color as the only indicator.

### 10.9 Cards

-   White surface.
-   16px radius.
-   Hairline border where useful.
-   One subtle shadow tier at most.
-   Consistent internal padding, typically 16--24px.

### 10.10 Status pills

Define shared semantic variants such as:

-   Active.
-   Inactive.
-   Pending.
-   Completed.
-   Failed.
-   Draft.
-   Overdue.
-   Connected.
-   Disconnected.
-   Syncing.

Keep wording consistent across customer and admin surfaces.

### 10.11 Tables

-   White rows.
-   Subtle bottom borders.
-   No default zebra striping.
-   Strong column labels.
-   Right-align numeric values.
-   Use tabular numerals.
-   Provide sorting and filtering affordances where needed.
-   Keep row actions discoverable.
-   Support responsive overflow or a mobile-specific presentation.

### 10.12 Metric cards

-   White surface.
-   16px radius.
-   Hairline border.
-   20px padding.
-   Large, clear value.
-   Muted label.
-   Optional small trend indicator.
-   Trend must include a label or accessible explanation; do not rely on
    green/red alone.

### 10.13 Dialogs and drawers

-   White surface.
-   24px radius for modal/sheet surfaces.
-   Clear title and description.
-   One primary action.
-   Destructive confirmation when required.
-   Correct focus management and Escape behavior.
-   Scrim behind blocking dialogs.

### 10.14 Toasts

-   Dark ink background.
-   White text.
-   12px radius.
-   Brief, non-blocking.
-   Include an icon only when it improves recognition.
-   Do not use toast as the only way to communicate a critical error.

### 10.15 Skeletons

-   Use hairline-soft or surface-sunken backgrounds.
-   Match the shape of the content being loaded.
-   Avoid excessive shimmer.
-   Respect reduced motion.
-   Never use a loading skeleton when a clear empty state is more
    appropriate.

## 11. AccountsKit-Specific UI Patterns

Create reusable components for:

-   Workspace switcher.
-   Company switcher.
-   Tool launcher and tool cards.
-   Tool availability and entitlement states.
-   Integration connection cards.
-   Sync status and sync history.
-   Accounting summary cards.
-   Ledger and transaction tables.
-   Invoice and bill rows.
-   Tax summaries.
-   Document attachments.
-   Audit event rows and timelines.
-   Admin metric tiles.
-   Admin navigation.
-   User and workspace tables.
-   Role and permission displays.
-   Notification center.

Do not copy property-marketplace components or GHOR-specific labels from
the reference.

## 12. Navigation

### 12.1 Public website

Use a simple top navigation with clear product, features, pricing,
resources, and sign-in actions. On mobile, collapse into an accessible
menu.

### 12.2 Customer application

Use a stable application shell with:

-   Primary navigation.
-   Current workspace/company context.
-   Tool access.
-   Notifications.
-   User profile and settings.

Do not overload the sidebar with every action. Group related items.

### 12.3 Admin application

Use a persistent sidebar on desktop with sections such as:

-   Overview.
-   Users.
-   Workspaces.
-   Companies.
-   Tools.
-   Access and roles.
-   Subscriptions.
-   Integrations.
-   Jobs and monitoring.
-   Audit logs.
-   Platform settings.

Collapse the sidebar into a drawer at smaller widths.

## 13. Dashboard Design

### 13.1 Customer dashboard

Prioritize the user's current company and enabled tools.

Use a small number of meaningful financial summaries, recent activity,
alerts, and relevant shortcuts. Avoid a wall of metrics.

### 13.2 Admin dashboard

Use operational metrics, recent activity, system health, and clear paths
to manage users, workspaces, and tools.

Tables should be information-dense but readable. Use restrained chart
colors and consistent axes/labels.

## 14. Charts and Financial Data Visualization

-   Use primary blue for the principal series.
-   Use muted neutrals for comparison series.
-   Reserve status colors for semantically meaningful statuses.
-   Label axes, units, and periods.
-   Provide tooltips and accessible summaries.
-   Avoid 3D charts and decorative chart effects.
-   Avoid misleading truncated axes.
-   Use consistent date and currency formats.
-   Make empty, loading, and error states explicit.

## 15. Responsive Layout

Design for desktop, laptop, tablet, and mobile.

-   Establish consistent page gutters.
-   Use a readable maximum content width.
-   Collapse navigation appropriately.
-   Avoid horizontal overflow.
-   Tables must scroll or transform into a mobile-friendly layout.
-   Dialogs should fit within small viewport heights.
-   Maintain 44px minimum touch targets.
-   Keep the most important actions reachable on mobile.

## 16. Accessibility

Target WCAG 2.2 AA where practical.

-   Semantic HTML.
-   Keyboard-accessible controls.
-   Visible focus indicators.
-   Proper form labels and error associations.
-   Correct dialog focus management.
-   Sufficient contrast.
-   Screen-reader labels for icon-only controls.
-   No color-only status communication.
-   Reduced-motion support.
-   Minimum 44px touch targets.
-   Logical heading hierarchy.

## 17. Design by Product Surface

### Public website

-   More generous whitespace.
-   Larger marketing headings.
-   Clear feature storytelling.
-   Consistent primary CTA.
-   Product screenshots and illustrations only where they clarify
    functionality.
-   Same palette and typography as the applications.

### Customer application

-   Compact and efficient.
-   Content-first.
-   Clear workspace and company context.
-   Consistent tool navigation.
-   Calm financial tables and summaries.

### Super Admin Control Center

-   Same brand and tokens.
-   More information-dense layout.
-   Strong table and filter patterns.
-   Clear role and permission indicators.
-   Visible audit and operational context.
-   No separate admin color identity.

## 18. Implementation with Tailwind and shadcn/ui

-   Define tokens centrally.
-   Map tokens to CSS variables and Tailwind theme values.
-   Customize shadcn/ui components to AccountsKit.
-   Remove conflicting default zinc/slate styles.
-   Avoid arbitrary one-off hex values in components.
-   Use semantic class names and component variants.
-   Keep icon and animation conventions consistent.
-   Ensure all three product surfaces import the same token package.

## 19. Design QA Checklist

Before approving a screen, verify:

-   Uses the correct shared palette.
-   Typography follows the defined hierarchy.
-   Spacing is consistent.
-   Radius uses an approved tier.
-   Only one primary action dominates.
-   Icons use the approved family.
-   Animated icons have a meaningful purpose.
-   Motion respects reduced-motion preferences.
-   Loading, empty, error, and success states exist.
-   Focus and keyboard behavior work.
-   Text and controls have sufficient contrast.
-   Financial figures are formatted correctly.
-   Responsive layout works.
-   No unnecessary gradients, shadows, or decoration.
-   No GHOR branding or property-specific components remain.

## 20. Governance

This file is the visual source of truth for AccountsKit.

When changing a token:

1.  Update this document.
2.  Update the shared token implementation.
3.  Check all three product surfaces.
4.  Update affected components and screenshots.
5.  Run visual and accessibility QA.

Do not create parallel design systems for the website, customer app, or
admin app.

Any new color, radius, type style, shadow tier, or motion behavior must
have a semantic purpose and be documented before adoption.

------------------------------------------------------------------------

**End of design system.**
