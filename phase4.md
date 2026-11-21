# BOOKMYMARK — DESKTOP EXPERIENCE POLISH
# VISUAL REDESIGN, BOOKMARK LAYOUT, CATEGORY DESIGN & POPUP IMPROVEMENT
## Chrome + Brave + Firefox | Existing WXT + React Extension

You are now improving the existing BookMyMark browser extension.

The extension is fully functional and production-connected.

Current working features:

- Google authentication.
- Supabase authentication.
- Real production bookmarks.
- Right-click saving.
- Bookmark fetching.
- Chrome support.
- Brave support.
- Firefox support.
- Android ↔ Extension synchronisation.
- Existing AI-generated tags and summaries.
- Existing bookmark metadata and preview handling.
- Existing category and favourite functionality.

Everything is working correctly.

**The task is to substantially improve the visual quality, layout, usability, readability and overall desktop experience without breaking any working functionality.**

I have supplied a screenshot of the current desktop library.

Inspect that screenshot carefully and use it as a baseline for identifying visual issues.

The current dark theme and basic monochrome colour palette are good. Do not unnecessarily replace the established brand identity.

The problems are mainly:

1. Bookmark cards are stretched unnecessarily.
2. Huge empty spaces appear inside cards.
3. The overall grid does not use available space efficiently.
4. The visual hierarchy is weak.
5. Some text is too small and difficult to read.
6. Metadata has insufficient visual emphasis and contrast.
7. Category presentation needs more visual richness.
8. The header and sidebar spacing need refinement.
9. The extension popup needs better composition and alignment.
10. The whole interface needs to feel more polished, consistent and intentional.

The goal is a premium desktop bookmark manager, not a generic SaaS dashboard.

---

# 1. PROTECT THE WORKING PRODUCT — ABSOLUTE RULE

Read the root `AGENTS.md` before making any changes.

The Android application is in production and must remain completely untouched.

The following are protected:

- `frontend/src/`
- `frontend/android/`
- `frontend/capacitor.config.ts`
- Existing mobile screens.
- Existing mobile components.
- Existing Android UI and UX.
- Existing SQLite implementation.
- Existing backend.
- Existing Cloudflare Worker.
- Existing Supabase schema and migrations.
- Existing RLS policies.
- Existing production bookmark data.
- Existing AI classification pipeline.
- Existing authentication and saving logic.

The browser extension's existing functional services are also protected from unnecessary changes.

You may change:

- Extension popup presentation.
- Extension library-page components.
- Extension-local styles.
- Extension-local layout.
- Extension-local presentation hooks.
- Extension-local navigation presentation.
- Extension-specific visual utilities.

You must preserve:

- Authentication.
- Google OAuth.
- Supabase session persistence.
- Bookmark creation.
- Bookmark fetching.
- Duplicate protection.
- Realtime synchronisation.
- Right-click menus.
- Background service-worker behaviour.
- Browser compatibility.
- Existing data contracts.
- Existing production integration.

Do not rewrite working services just to improve the UI.

Do not change APIs, database structures, Worker routes or environment variables.

Do not create a new database.

Do not deploy or publish anything.

Do not change the existing production Android application.

Before editing:

1. Inspect Git status.
2. Preserve existing changes.
3. Identify all extension files.
4. Inspect the working extension architecture.
5. Take baseline screenshots.
6. Verify the current save, authentication and sync flows.

After editing, compare Git status again and verify all protected areas remain untouched.

---

# 2. FIRST: UNDERSTAND THE ACTUAL MOBILE DESIGN

The existing Android application is the design reference.

Do not guess the mobile application's category colours or styling.

Inspect the actual mobile source in read-only mode and identify:

- Exact colour tokens.
- Exact category gradient definitions.
- Category-to-gradient mappings.
- Typography.
- Font weights.
- Spacing.
- Bookmark card structure.
- Image treatment.
- Category tile design.
- Empty states.
- Dark theme.
- Light theme.
- Bookmark detail behaviour.

Record the exact relevant visual tokens.

Reproduce these inside the extension's own styles.

**Do not modify the mobile application's original components or design tokens.**

Do not invent a new colour system.

Do not introduce random gradients.

Category colours must visually match the existing Android category design.

The desktop interface should immediately feel like the same BookMyMark application.

---

# 3. FIX THE MAIN HOME SCREEN LAYOUT

This is the highest-priority visual problem.

Inspect the supplied screenshot.

The current bookmark cards in the first row have nearly identical heights even though their content varies significantly.

For example:

- One card contains a tall video preview.
- Another contains a landscape thumbnail and a short title.
- Another has a shorter preview and a small summary.
- Yet the borders of these cards extend to almost the same height.

This creates large unused spaces inside the cards.

**Fix the actual layout cause, not just the visual appearance.**

Inspect:

- Grid configuration.
- `grid-auto-rows`.
- `align-items`.
- `align-self`.
- Fixed `height`.
- `min-height`.
- `height: 100%`.
- Flex growth.
- Card wrappers.
- Image dimensions.
- Parent overflow.
- Row stretching.
- Responsive breakpoints.

Remove unnecessary height constraints that force short bookmark cards to fill a much taller row.

### Required card behaviour

Every bookmark card should occupy the space its actual content requires.

Short card = compact card.

Long card = taller card.

Tall preview = appropriately taller card.

Landscape preview = compact landscape card.

No giant empty internal space.

Do not use arbitrary fixed card heights.

Do not artificially add empty summaries or metadata to equalise the cards.

### Masonry / waterfall layout

Use a proper responsive desktop gallery where cards of varying heights are arranged efficiently.

Research current browser compatibility before selecting a layout technique.

Important:

Do not depend on `display: grid-lanes` or experimental native CSS masonry for this extension. It is not reliably available across the Chromium and Firefox versions we are targeting.

Prefer the simplest stable cross-browser solution.

Evaluate:

- CSS multi-column layout with `break-inside: avoid`.
- Existing proven masonry implementation, if one is already present.
- A minimal responsive Grid implementation with natural card heights.

For a visual bookmark gallery, CSS columns may be suitable because they distribute differently sized cards into compact vertical lanes.

However, verify visual order and keyboard navigation.

If CSS columns create confusing reading order or reshuffle content unnecessarily, retain a normal Grid layout with naturally sized cards rather than introducing a complicated JavaScript masonry system.

Do not install a heavy masonry library without a demonstrated need.

Do not use experimental CSS features as the only layout implementation.

### Card spacing

Establish consistent values for:

- Horizontal column gap.
- Vertical card gap.
- Card internal padding.
- Image-to-title spacing.
- Title-to-summary spacing.
- Metadata separation.

The gaps should feel intentional and balanced.

Avoid enormous gaps.

Avoid cards touching each other.

Avoid excessive padding.

---

# 4. IMPROVE THE BOOKMARK CARDS

The bookmark card is the most frequently repeated visual component.

It deserves special attention.

### Image area

- Preserve the existing preview-image service.
- Use correct source dimensions/aspect ratios where available.
- Preserve portrait and landscape distinctions.
- Do not stretch images.
- Do not force every image into the same crop.
- Avoid hiding meaningful content.
- Use sensible maximum image heights for tall previews.
- Maintain consistent border radius.
- Keep platform indicators small and aligned.
- Prevent image layout shifts.
- Preserve the actual working fallback behaviour.

The card image should feel like part of the card, not like an unrelated rectangle.

### Title

The title must be easy to read.

- Increase readability where necessary.
- Use an appropriate font weight.
- Maintain consistent spacing.
- Allow a sensible number of lines.
- Use controlled truncation.
- Avoid words being clipped awkwardly.
- Keep complete titles available in the detail view.
- Handle long URLs and unbroken text safely.

Never shrink the font merely to fit a long title.

### Summary

- Use readable font size.
- Improve contrast.
- Keep line height comfortable.
- Display a concise preview.
- Avoid excessive truncation.
- Show the complete available summary in the detail view.

Do not generate new summaries.

### Category label

Make the category clear but understated.

Use appropriate spacing and consistent typography.

The category label must come from the actual bookmark record.

### Metadata

Improve the visibility of:

- Platform/domain.
- Saved time.
- Other existing useful metadata.

The current screenshot makes these details too faint.

Improve contrast while keeping them secondary to the title.

Do not make metadata tiny.

### Card interaction

Implement polished hover and focus behaviour:

- Very subtle border change.
- Small and controlled visual feedback.
- Clear clickable area.
- Consistent cursor.
- Proper keyboard focus.
- No excessive scaling or bouncing.

Clicking a bookmark should open the existing desktop detail interface.

Do not add unnecessary action buttons to every card.

Keep actions accessible without making each card visually crowded.

---

# 5. CATEGORY SCREEN — RESTORE THE COLOURFUL MOBILE IDENTITY

The current category experience does not have the visual richness of the mobile application.

This needs to improve substantially.

Inspect the actual Android category tile design.

Identify the existing gradients and exact mapping.

Use the same category gradients in the extension.

### Category tiles

Each category tile should feel like a distinct visual destination.

Requirements:

- Rich but controlled gradient backgrounds matching mobile.
- Correct text contrast.
- Large, readable category names.
- Bookmark count.
- Appropriate corner radius.
- Consistent tile height and spacing.
- Beautiful hover state.
- Subtle interaction feedback.
- Correct dark and light theme compatibility.

Use the same category colour mapping as Android.

Do not invent new gradient colours simply to make the screen look colourful.

Do not apply gradients to the entire interface.

Keep the rest of the BookMyMark identity monochrome.

### Responsive category grid

Use:

- Two columns on normal narrow and medium widths, where appropriate.
- Three columns on larger widths if the tiles retain their proportions.
- Four columns only when the available space justifies it.

Do not stretch category tiles across unnecessarily wide areas.

Maintain consistent tile proportions.

### Dynamic category data

Categories must come from actual bookmark records.

Do not add hardcoded empty categories.

New categories introduced by the existing AI classification system should appear automatically when supported by the stored data.

Category counts must be correct.

Clicking a category should show only the associated real bookmarks.

Do not modify the category database model.

Do not create a new classification service.

### Category visual fallback

If a new category does not have an exact existing gradient mapping, use the existing neutral fallback or the documented mobile fallback.

Never generate a random gradient on every render.

A category's visual identity must remain stable.

---

# 6. IMPROVE THE OVERALL HOME HEADER AND SIDEBAR

The existing structure is familiar, so retain its navigation concept.

Refine the visual balance.

### Sidebar

The sidebar should feel elegant and compact.

Improve:

- Width.
- Internal padding.
- Brand alignment.
- Logo size.
- Menu spacing.
- Selected navigation style.
- Icon alignment.
- Count badges.
- Account section alignment.
- Theme toggle placement.

The current sidebar consumes more space than necessary at some widths.

Use a controlled width and responsive behaviour.

The active navigation item should be clearly distinguishable.

Do not make every navigation element look like a large rounded button.

### Brand header

Align:

- Logo.
- BookMyMark wordmark.
- Tagline.

Make sure vertical alignment is exact.

Keep the brand compact.

### Main content header

The Home title and bookmark count should sit in a logical hierarchy.

Platform filter controls should not create a large empty horizontal region.

Allow them to wrap cleanly on narrower widths.

Keep:

- All.
- Dynamic platforms.

Do not add categories to the Home filter row.

Use consistent button heights and typography.

The header should have enough breathing room without wasting vertical space.

### Main content width

Use the available browser width efficiently.

Do not let bookmark cards become excessively wide.

Set appropriate content constraints.

At 1920px, the four-column layout in the screenshot should be redesigned to use its width more effectively and produce natural-height cards.

At smaller widths, reduce columns gracefully.

---

# 7. SEARCH SCREEN — MAKE IT ACTUALLY COMFORTABLE TO USE

The desktop search interface needs the same attention to alignment and typography.

Requirements:

- Clear search heading.
- Properly sized search field.
- Comfortable input height.
- Good focus border.
- Visible search icon.
- Clear button.
- Readable search results.
- Consistent bookmark cards.
- Correct result count only when available.
- Proper empty state.
- Proper no-results state.
- Useful keyboard support.

The search field must be visually prominent without dominating the page.

Use the existing search logic and data.

Do not invent a new search API.

Do not add another search engine.

Do not change database indexes.

Do not introduce a new backend.

Search results must use the same improved bookmark card layout as Home.

---

# 8. FAVORITES SCREEN

Bring Favorites to the same level of visual quality.

- Use the same bookmark card design.
- Use the same natural card heights.
- Use the same image rules.
- Use readable typography.
- Keep filtering behaviour consistent where supported.
- Preserve existing favourite logic.
- Show a clean empty state.

Changes made in the extension must continue to appear in Android.

Do not create a separate favourites system.

---

# 9. BOOKMARK DETAIL PANEL

Review the existing desktop detail panel.

Improve its composition.

Requirements:

- Proper panel width.
- Correct alignment.
- Consistent spacing.
- Readable title.
- Comfortable summary width.
- Proper tag arrangement.
- Clean image treatment.
- Well-aligned action controls.
- Natural scrolling.
- Clear close button.
- Responsive behaviour.

Use the familiar mobile design as the reference.

Do not create a completely different visual language.

Do not clip the end of long content.

Use appropriate line wrapping.

Ensure the fixed action area, if present, never overlaps scrollable content.

On narrow windows, use an appropriate full-width presentation.

---

# 10. LIGHT AND DARK THEMES

The current base colour system is good.

Do not replace it.

Preserve the existing monochrome light and dark themes.

Improve only where needed:

- Text contrast.
- Border contrast.
- Secondary metadata.
- Input backgrounds.
- Focus states.
- Hover states.
- Disabled states.
- Empty states.

The category gradients must match the actual mobile design in both themes.

Do not introduce coloured backgrounds throughout the application.

Use consistent contrast.

Test both themes across every screen.

The selected theme must persist across popup and library page using the existing preference mechanism, where available.

Do not introduce a new settings backend.

---

# 11. EXTENSION POPUP — A SEPARATE IMPORTANT REDESIGN

The popup currently works but needs much better composition and alignment.

Inspect the existing popup source and actual rendered interface before changing it.

**Do not replace its functionality. Redesign its presentation.**

The popup should feel like a polished compact version of BookMyMark.

### Header

- Proper logo alignment.
- BookMyMark wordmark.
- Compact layout.
- Correct spacing.
- No unnecessary tagline repetition.
- Theme-consistent presentation.

### Current webpage section

Show:

- Current website favicon, if available.
- Page title.
- Domain.
- Cleanly shortened URL.
- Appropriate spacing.

Long titles must wrap or truncate cleanly.

### Save button

Make the main saving action visually clear.

- Full, appropriate button width.
- Proper button height.
- Correct icon.
- Well-aligned label.
- Clear loading state.
- Clear saved state.
- Clear failure state.
- Prevent rapid duplicate clicks.

Keep the current actual saving action.

Do not change the production save process.

### Recent bookmarks

Show a compact, well-spaced recent-items list.

Use actual production bookmark data.

Display enough information to recognise the saved item.

Avoid displaying too many items inside the small popup.

Provide an Open Library action to access the complete dashboard.

### Account section

Align the avatar, user identity and sign-out control properly.

Long email addresses must truncate cleanly.

Do not allow account text to overlap controls.

### REMOVE THE UNNECESSARY FOOTER TEXT

Completely remove the current unnecessary bottom text/line:

"Cloud sync"

Do not replace it with:

- Cloud connected.
- Realtime enabled.
- Sync active.
- AI-powered.
- Smart library.
- Any other decorative technical status.

The actual synchronisation must continue working silently.

Only show a user-facing success or error when an actual operation requires feedback.

Do not remove the underlying Realtime or authentication services.

### Popup dimensions

Use an appropriate desktop popup width and height.

Avoid making it unnecessarily long.

Do not compress all content.

Use a carefully designed vertical layout that fits the browser popup.

Make the interface readable without forcing users to scroll excessively.

---

# 12. REMOVE GENERATED-SOUNDING TEXT THROUGHOUT THE UI

The product should speak naturally.

Remove unnecessary promotional or technical text.

Do not display:

- Cloud sync.
- AI-powered library.
- Your digital knowledge hub.
- Smart productivity workspace.
- Intelligent organisation.
- Seamless experience.
- Your journey starts here.
- Unlock your potential.
- Powered by AI badges.
- Fake cloud connection indicators.
- Repeated explanations about Realtime.

Prefer concise natural interface language:

- Home.
- Categories.
- Search.
- Favorites.
- All.
- Save.
- Open.
- Edit.
- Remove.
- Saved.
- Saving…
- Already saved.
- Try again.
- No bookmarks yet.
- No results.
- No favorites yet.
- No categories yet.

Actual AI-generated bookmark tags and summaries must remain visible when available.

Do not remove useful user content.

Do not rewrite real summaries to sound more promotional.

Do not add new AI-generated copy.

---

# 13. RESPONSIVE DESIGN — TEST REAL SCREEN SIZES

The extension library must adapt smoothly.

Test:

- 320px.
- 375px.
- 430px.
- 768px.
- 1024px.
- 1280px.
- 1440px.
- 1920px.

### Desktop

Use sufficient horizontal space without making cards excessively wide.

Use a balanced sidebar and content region.

Allow natural bookmark card heights.

### Medium screens

Reduce column count and sidebar width appropriately.

Avoid compressing the cards into unreadable widths.

### Narrow screens

Use a compact navigation treatment.

Display readable one- or two-column bookmark cards depending on available width.

Make the detail panel usable.

Avoid horizontal scrolling.

Do not blindly scale every element down.

Use responsive typography and controlled spacing.

The popup must also be independently tested at its actual rendered dimensions.

---

# 14. CROSS-BROWSER COMPATIBILITY

The extension must continue supporting:

- Chrome.
- Brave.
- Firefox.

Use the existing WXT architecture.

Do not change the extension ID strategy.

Do not change Firefox Gecko ID.

Do not modify OAuth redirect configuration.

Do not introduce Chrome-only `sidePanel` functionality.

Do not introduce experimental CSS masonry without a reliable fallback.

Prefer CSS features that work consistently across all three target browsers.

If a feature differs, use the existing browser abstraction.

Build and inspect both Chrome and Firefox outputs.

Test Brave using the Chromium build.

---

# 15. PERFORMANCE AND SCROLLING

The application should feel smooth and stable.

Fix:

- Unnecessary React re-renders.
- Card layout shifts.
- Image-loading jumps.
- Incorrect overflow.
- Nested scroll issues.
- Unnecessary animation.
- Repeated preview fetches.
- Excessive DOM complexity.

Use:

- Stable keys.
- Existing in-memory preview caching.
- Lazy-loaded images.
- Appropriate memoisation.
- CSS transitions for simple interactions.
- Proper scrolling containers.

Do not add a large animation library.

Do not install a heavy masonry package unless profiling proves it is necessary.

Do not add background polling.

Do not change the Realtime subscription architecture.

Do not make the extension slower in pursuit of visual effects.

---

# 16. ACTUAL VISUAL QUALITY ASSURANCE

This section is mandatory.

Do not assume the result looks correct because the TypeScript build succeeds.

### Before changes

Capture screenshots of:

- Existing popup.
- Home.
- Categories.
- Search.
- Favorites.
- Bookmark detail.
- Light theme.
- Dark theme.

### After changes

Capture the same screens again.

Compare before and after.

Inspect:

- Card heights.
- Empty spaces.
- Column spacing.
- Image proportions.
- Typography.
- Category gradients.
- Sidebar.
- Header.
- Popup alignment.
- Detail panel.
- Light theme.
- Dark theme.

Use actual browser screenshots.

Inspect the supplied screenshot's main layout problems and verify that they have been resolved.

### Important layout acceptance tests

For Home:

- Cards must not be stretched to the same height unnecessarily.
- No giant empty card interiors.
- Portrait previews must not dominate the entire row.
- Landscape previews must retain correct proportions.
- Cards must have natural content heights.
- Columns must have balanced spacing.
- New bookmarks must not cause unexpected layout jumps.

For Categories:

- Actual mobile category gradients must match.
- Tiles must be readable.
- Category count must be correct.
- New categories must appear automatically.

For Popup:

- Logo and header aligned.
- Current page section aligned.
- Save button positioned correctly.
- Recent items readable.
- Account section aligned.
- No unnecessary footer line.
- No "Cloud sync" text.
- No horizontal overflow.

### Functional regression tests

Verify:

1. Google sign-in still works.
2. Session restoration still works.
3. Right-click saving still works.
4. Popup saving still works.
5. Bookmark data still loads.
6. Search still works.
7. Categories still work.
8. Favourites still work.
9. Detail actions still work.
10. Android-to-extension sync still works.
11. Extension-to-Android sync still works.
12. Realtime subscriptions do not duplicate.
13. No production data changes occurred other than explicitly user-initiated operations.

---

# 17. BUILD AND FINAL HANDOVER

Do not deploy or publish anything.

Do not modify the backend.

Do not change Supabase.

Do not touch Android.

Do not publish a new Chrome Web Store or AMO release.

Run the appropriate existing extension type checks, tests and browser builds.

Verify the complete UI manually where possible.

At the end, provide:

1. What visual issues were fixed.
2. How the card layout changed.
3. How category gradients now match Android.
4. What changed in the popup.
5. What happened to the unnecessary footer text.
6. Screenshots before and after.
7. Chrome build result.
8. Firefox build result.
9. Brave test result.
10. Functional regression results.
11. Any issue that could not be verified.

Do not claim that a browser passed manual testing unless it was actually tested.

Do not begin another feature phase.

Stop after this visual refinement and wait for my review.

---

# FINAL DESIGN STANDARD

The theme and overall colours are already good. Do not unnecessarily change them.

The goal is to improve the actual quality of the experience:

- Better alignment.
- Better card proportions.
- Natural card heights.
- No wasted internal space.
- Better typography.
- Much higher readability.
- Beautiful category gradients matching Android.
- A cleaner and more useful popup.
- Consistent detail layouts.
- Responsive behaviour.
- Smooth scrolling.
- No unnecessary frontend messaging.

Do not confuse more animations or more components with better design.

Make the interface feel professionally designed, not merely decorated.

**BookMyMark should look beautiful because every element is in the right place, has the right size, and serves a clear purpose.**

Preserve everything that already works. Make the visual experience significantly better.