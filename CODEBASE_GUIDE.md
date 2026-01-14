# DailyRx Builder Codebase Guide

This document provides a detailed overview of the DailyRx Builder codebase to assist in maintenance and future development. It outlines the key files, structure, and functionality of the Card Builder.

## 1. Core Structure

The application is built using standard web technologies with no build step required (Vanilla JS, HTML, CSS).

### Files
*   **`CardBuilder.html`**: The main entry point. Contains the DOM structure, sidebar toolbars, and the canvas area.
*   **`script.js`**: Contains all the logic for the application, including DOM manipulation, event listeners, template rendering, and export functionality.
*   **`style.css`**: Defines the visual styling, including variables for themes, fonts, and component styles.
*   **`card_settings.json`**: Stores configuration for default templates and other settings (currently not heavily used but available for extension).

---

## 2. User Interface (UI) Components

### Sidebar (`#pro-sidebar`)
The sidebar is the centralized control panel for editing elements. It is divided into logical **Sections** that dynamically show/hide based on the selected element.

| Section ID | Name | Purpose | Visibility Logic (script.js) |
| :--- | :--- | :--- | :--- |
| `#section-typography` | Typography | Controls Font Family, Size, Weight, Text Color, Alignment, Case. | visible if `isText` OR `isIcon` |
| `#section-layout` | Position & Layout | Controls Width, Padding, and Margins/Spacing. | Always visible for active elements |
| `#section-appearance` | Appearance | Controls Background Color, Borders, Corner Radius, Shadows, Glass Effect. | visible if `isShape` OR `isBlock`. Label changes dynamically ("Fill" vs "Background"). |

**Dynamic Logic Location:** `updateSidebar()` function in `script.js` (~line 430).

### Top Navigation (`nav`)
*   **Theme Selectors**: Quick switches for global accent color and background mode.
*   **Font Quick-Switch**: A dropdown to change the global document font (separate from element-specific fonts).
*   **Export Buttons**: `Save HTML` and `Export PNG`.

### Canvas (`#card-container`)
*   Contains the `#product-card`.
*   Blocks (`.builder-block`) are the main draggable rows.
*   Elements inside blocks are `contenteditable="true"` for direct text editing.

---

## 3. Key Functionality & Functions (`script.js`)

### State Management
*   `activeElement`: The currently clicked element (e.g., an `h1` or `img`).
*   `activeBlock`: The currently clicked parent row (container).
*   `selectedElements` / `selectedBlocks`: Sets defining the multi-selection state.

### Core Functions

#### `setStyle(prop, val)`
*   **Location**: ~line 180
*   **Purpose**: The universal function to apply styles to the currently selected element(s).
*   **How it works**:
    1.  Determines the target (active element or selection).
    2.  Switch statement handles specific properties (e.g., `font`, `color`, `bg`).
    3.  **Special Handling**:
        *   `font`: Removes all existing `.font-*` classes before adding the new one.
        *   `bg`: Handles transparent vs color inputs.
        *   `delete`: Removing elements.

#### `updateSidebar()`
*   **Location**: ~line 405
*   **Purpose**: Refreshes the Sidebar UI to match the current selection.
*   **Key Logic**:
    *   **Context Detection**: Checks if the target is Text, Icon, or Shape/Block.
    *   **Visibility Toggling**: Hides `#section-typography` for shapes to prevent user confusion.
    *   **Value Sync**: Reads the current computed styles of the element (e.g., font size, color) and updates the input values in the sidebar so they match the reality.

#### `renderTemplates()`
*   **Location**: ~line 2100
*   **Purpose**: Generates the grid of available templates in the "Templates" modal.
*   **Features**:
    *   Generates mini-HTML previews of each template.
    *   Handles **Bookmarking** (Star icon interactions).
    *   Filters by Category (Modern, Clean, Text, Bookmarks).

#### `toggleBookmark(id)`
*   **Location**: ~line 1850
*   **Purpose**: Toggles the saved state of a template ID in `localStorage`.

---

## 4. Fonts & Typography

### CSS Classes
Fonts are managed via utility classes defined in `style.css` (e.g., `.font-inter`, `.font-playfair`).
*   **Imports**: All Google Fonts are imported at the top of `style.css`.
*   **Usage**: The `setStyle('font', ...)` function toggles these classes.

### Adding New Fonts
1.  Add the Google Fonts import URL to `style.css`.
2.  Add a generic class in `style.css` (e.g., `.font-new { font-family: 'New Font', sans-serif; }`).
3.  Add the option to the `<select>` dropdown in `CardBuilder.html`.

---

## 5. Troubleshooting Common Issues

*   **"I can't change the color of a dot/shape"**
    *   **Solution**: Ensure you are using the "Shape Fill / Color" picker in the Appearance section. The "Text Color" picker will be hidden for shapes.
*   **"Fonts aren't loading"**
    *   **Solution**: Check the `@import` URL in `style.css`. It must rely on a valid Google Fonts API request.
*   **"Export looks different"**
    *   **Solution**: `html2canvas` has some limitations with advanced CSS like `backdrop-filter` or complex gradients. Try converting complex effects to simple standard CSS if export fidelity is critical.
