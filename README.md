# Plotwise

A lightweight, browser-based garden planner. Plans are drawn to scale and saved automatically in the current browser.

## Run and debug in VS Code

Press **F5** and choose **Plotwise: Open in Safari**. VS Code starts the web server and opens the planner in Safari.

Safari is not supported by VS Code's built-in browser debugger, so this profile opens the app without attaching a JavaScript debugger. Use Safari's Web Inspector for JavaScript debugging.

To run the web server without the debugger, use the VS Code terminal:

```sh
npm start
```

Then open <http://localhost:8000>.

The server script uses Python's built-in HTTP server; it does not install project dependencies.
The plan status bar displays a subtle UTC date/time version ID. Use the `update-plotwise-version` skill to refresh it.

## Using the planner

- Choose metric or imperial units. Start on the infinite grid by drawing the plot outline; click at least three corners and watch each edge's length and angle update as you move the cursor. Angles are measured counterclockwise from the horizontal axis. The finished outline defines the plot's dimensions.
- Add a garden bed or structure, then click its corners to draw any polygon shape. Click the first corner or choose **Finish shape** to close it. Self-crossing shapes are rejected.
- Use the ruler toggle in the canvas toolbar to show or hide edge lengths and angles while drawing and on completed plot outlines, beds, and structures.
- Snapping is enabled by default on a 10 cm grid, with nearby boundary and item corners as snap targets. Toggle **Snap** in the canvas toolbar, or hold **Alt** while drawing or dragging to bypass it. Hold **Shift** while placing boundary corners or a structure's first edge to constrain its angle to 15° increments.
- Scroll over the canvas to zoom toward the pointer, or hold **Space** and drag to pan across the infinite grid. **Fit** recenters the plot and restores 100% zoom.
- With **Select** active and **Dims** enabled, click a plot or item edge dimension to edit its length and angle directly on the label, then apply or cancel. Each edge can have its own length, so shapes do not need matching opposite sides. The edge keeps its starting corner fixed; following corners move together. Changes that make a shape cross itself are rejected.
- Select an item to choose its surface texture in the details pane. Presets include planting rows, soil, grass, mulch, gravel, paving stones, and timber decking.
- Select an item and drag a corner handle to resize it around the opposite corner, or enter exact overall dimensions in the details pane. Drag the round handle above an item to rotate it; hold **Shift** to snap to 15° increments, or enter an exact angle in the Rotation field.
- Choose **Measure** and click two points to check their distance. Measure snaps to nearby plot and item corners even when grid snapping is off; hold **Alt** to bypass snapping. The temporary tape stays visible until you measure again, clear it, or press **Escape**; it is not saved with the plan. Its label follows the **Dims** toggle.
- Use **Clear** to remove the plot and all placed items while keeping the plan name and units.
- Plans save automatically in this browser. Use **Export plan** to download an SVG or **Print** for a paper copy.
