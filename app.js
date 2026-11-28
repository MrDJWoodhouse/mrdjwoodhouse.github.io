(() => {
  "use strict";

  const STORAGE_KEY = "plotwise-plan-v1";
  const METERS_PER_FOOT = 0.3048;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const starterBoundary = [
    { x: 0.6, y: 0.7 },
    { x: 10.9, y: 0.5 },
    { x: 11.4, y: 3.6 },
    { x: 9.2, y: 7.35 },
    { x: 1.2, y: 7.05 },
    { x: 0.45, y: 3.4 },
  ];
  const defaultPlan = () => ({
    name: "My garden",
    units: "metric",
    width: 12,
    height: 8,
    snapEnabled: true,
    boundary: [],
    objects: [],
    selectedId: null,
  });

  const elements = {
    unitSelect: document.querySelector("#unitSelect"),
    planName: document.querySelector("#planName"),
    canvasFrame: document.querySelector("#canvasFrame"),
    planSvg: document.querySelector("#planSvg"),
    canvasBackground: document.querySelector("#canvasBackground"),
    gardenLayer: document.querySelector("#gardenLayer"),
    objectsLayer: document.querySelector("#objectsLayer"),
    draftLayer: document.querySelector("#draftLayer"),
    drawingHint: document.querySelector("#drawingHint"),
    drawingInstruction: document.querySelector("#drawingInstruction"),
    measurementReadout: document.querySelector("#measurementReadout"),
    finishBoundaryButton: document.querySelector("#finishBoundaryButton"),
    cancelDrawingButton: document.querySelector("#cancelDrawingButton"),
    addBedButton: document.querySelector("#addBedButton"),
    addStructureButton: document.querySelector("#addStructureButton"),
    snapToggle: document.querySelector("#snapToggle"),
    snapStepLabel: document.querySelector("#snapStepLabel"),
    emptyCanvas: document.querySelector("#emptyCanvas"),
    detailTitle: document.querySelector("#detailTitle"),
    detailBadge: document.querySelector("#detailBadge"),
    emptyDetails: document.querySelector("#emptyDetails"),
    itemDetails: document.querySelector("#itemDetails"),
    edgeDetails: document.querySelector("#edgeDetails"),
    edgeLength: document.querySelector("#edgeLength"),
    edgeAngle: document.querySelector("#edgeAngle"),
    edgeEditError: document.querySelector("#edgeEditError"),
    itemName: document.querySelector("#itemName"),
    itemWidth: document.querySelector("#itemWidth"),
    itemHeight: document.querySelector("#itemHeight"),
    itemX: document.querySelector("#itemX"),
    itemY: document.querySelector("#itemY"),
    positionNote: document.querySelector("#positionNote"),
    sidebarRight: document.querySelector(".sidebar-right"),
    summaryWidth: document.querySelector("#summaryWidth"),
    summaryHeight: document.querySelector("#summaryHeight"),
    summaryItems: document.querySelector("#summaryItems"),
    zoomValue: document.querySelector("#zoomValue"),
    coordinates: document.querySelector("#coordinates"),
    undoButton: document.querySelector("#undoButton"),
    redoButton: document.querySelector("#redoButton"),
    saveStatusText: document.querySelector("#saveStatusText"),
    saveStatusDot: document.querySelector("#saveStatusDot"),
    saveMessage: document.querySelector("#saveMessage"),
  };

  let state = loadPlan();
  let activeTool = "select";
  let boundaryDraft = [];
  let selectedBoundaryIndex = null;
  let edgeEditError = "";
  let structureDraft = null;
  let cursorPoint = null;
  let dragState = null;
  let panState = null;
  let panX = 0;
  let panY = 0;
  let spacePressed = false;
  let suppressNextClick = false;
  let zoom = 1;
  let undoStack = [];
  let redoStack = [];
  let saveTimer;

  function isStarterBoundary(boundary, width, height) {
    return Array.isArray(boundary) &&
      boundary.length === starterBoundary.length &&
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      boundary.every((point, index) =>
        point &&
        Math.abs(point.x / width - starterBoundary[index].x / 12) < 0.000001 &&
        Math.abs(point.y / height - starterBoundary[index].y / 8) < 0.000001
      );
  }

  function loadPlan() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return defaultPlan();
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.objects)) {
        throw new Error("The saved plan has an invalid format.");
      }
      const savedBoundary = Array.isArray(parsed.boundary) ? parsed.boundary : defaultPlan().boundary;
      const hasValidBoundary = savedBoundary.every((point) =>
        point && Number.isFinite(point.x) && Number.isFinite(point.y)
      );
      if (!hasValidBoundary) setSaveStatus("Saved boundary was invalid and has been cleared", true);
      const boundary = hasValidBoundary ? savedBoundary : defaultPlan().boundary;
      return {
        ...defaultPlan(),
        ...parsed,
        boundary: isStarterBoundary(boundary, parsed.width, parsed.height) ? [] : boundary,
        objects: parsed.objects.filter(isValidObject),
        snapEnabled: parsed.snapEnabled !== false,
      };
    } catch (error) {
      console.error("Could not load the saved Plotwise plan.", error);
      setSaveStatus("Could not load saved plan", true);
      return defaultPlan();
    }
  }

  function isValidObject(item) {
    return item && typeof item.id === "string" &&
      (item.kind === "bed" || item.kind === "structure") &&
      [item.x, item.y, item.width, item.height].every(Number.isFinite);
  }

  function savePlan() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setSaveStatus("All changes saved");
    } catch (error) {
      console.error("Could not save the Plotwise plan.", error);
      setSaveStatus("Could not save plan", true);
    }
  }

  function setSaveStatus(message, failed = false) {
    elements.saveStatusText.textContent = message;
    elements.saveStatusDot.classList.toggle("save-failed", failed);
    elements.saveMessage.textContent = failed
      ? "Storage unavailable — export your plan to keep a copy."
      : "Plan saved in this browser";
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(savePlan, 120);
  }

  function snapshot() {
    pushSnapshot(JSON.stringify(state));
  }

  function pushSnapshot(serialized) {
    undoStack.push(serialized);
    if (undoStack.length > 40) undoStack.shift();
    redoStack = [];
    updateHistoryButtons();
  }

  function restoreSnapshot(serialized) {
    state = JSON.parse(serialized);
    render();
    scheduleSave();
  }

  function updateHistoryButtons() {
    elements.undoButton.disabled = undoStack.length === 0;
    elements.redoButton.disabled = redoStack.length === 0;
  }

  function metersToDisplay(value) {
    return state.units === "imperial" ? value / METERS_PER_FOOT : value;
  }

  function displayToMeters(value) {
    return state.units === "imperial" ? value * METERS_PER_FOOT : value;
  }

  function formatDistance(value) {
    const shown = metersToDisplay(value);
    return `${Number(shown.toFixed(1))} ${state.units === "imperial" ? "ft" : "m"}`;
  }

  function getSnapStep() {
    return 0.1;
  }

  function getSnapTargets(excludeId = null) {
    const targets = [...state.boundary, ...boundaryDraft];
    for (const item of state.objects) {
      if (item.id !== excludeId) targets.push(...getObjectCorners(item));
    }
    return targets;
  }

  function getObjectCorners(item) {
    const radians = (item.rotation || 0) * Math.PI / 180;
    const axis = { x: Math.cos(radians), y: Math.sin(radians) };
    const perpendicular = { x: -axis.y, y: axis.x };
    const p0 = { x: item.x, y: item.y };
    const p1 = { x: p0.x + axis.x * item.width, y: p0.y + axis.y * item.width };
    const p3 = { x: p0.x + perpendicular.x * item.height, y: p0.y + perpendicular.y * item.height };
    const p2 = { x: p1.x + perpendicular.x * item.height, y: p1.y + perpendicular.y * item.height };
    return [p0, p1, p2, p3];
  }

  function getBoundaryBounds(points = state.boundary) {
    if (!points.length) return null;
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  }

  function normalizePlotCoordinates() {
    if (state.boundary.length < 3) return;
    const bounds = getBoundaryBounds();
    state.boundary = state.boundary.map((point) => ({
      x: point.x - bounds.minX,
      y: point.y - bounds.minY,
    }));
    state.objects.forEach((item) => {
      item.x -= bounds.minX;
      item.y -= bounds.minY;
    });
    state.width = Math.max(0.1, bounds.width);
    state.height = Math.max(0.1, bounds.height);
    panX = 0;
    panY = 0;
    zoom = 1;
  }

  function snapPoint(point, anchor, event = {}, excludeId = null) {
    let snapped = { ...point };
    const snapping = state.snapEnabled && !event.altKey;
    const step = getSnapStep();

    if (event.shiftKey && anchor) {
      const dx = snapped.x - anchor.x;
      const dy = snapped.y - anchor.y;
      const length = Math.hypot(dx, dy);
      if (length > 0) {
        const angle = Math.atan2(-dy, dx);
        const angleStep = Math.PI / 12;
        const constrainedAngle = Math.round(angle / angleStep) * angleStep;
        const constrainedLength = snapping ? Math.round(length / step) * step : length;
        snapped = {
          x: anchor.x + Math.cos(constrainedAngle) * constrainedLength,
          y: anchor.y - Math.sin(constrainedAngle) * constrainedLength,
        };
      }
    } else if (snapping) {
      snapped.x = Math.round(snapped.x / step) * step;
      snapped.y = Math.round(snapped.y / step) * step;
    }

    if (!snapping || event.shiftKey) return snapped;
    const tolerance = 0.16;
    let nearest = null;
    let nearestDistance = tolerance;
    for (const target of getSnapTargets(excludeId)) {
      const distance = Math.hypot(snapped.x - target.x, snapped.y - target.y);
      if (distance < nearestDistance) {
        nearest = target;
        nearestDistance = distance;
      }
    }
    return nearest ? { ...nearest } : snapped;
  }

  function snapStructureWidth(point, event = {}) {
    if (!state.snapEnabled || event.altKey || !structureDraft?.end || !structureDraft.start) return { ...point };
    const dx = structureDraft.end.x - structureDraft.start.x;
    const dy = structureDraft.end.y - structureDraft.start.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) return { ...point };
    const perpendicular = { x: -dy / length, y: dx / length };
    const signedWidth = (point.x - structureDraft.end.x) * perpendicular.x +
      (point.y - structureDraft.end.y) * perpendicular.y;
    const snappedWidth = Math.round(signedWidth / getSnapStep()) * getSnapStep();
    return {
      x: structureDraft.end.x + perpendicular.x * snappedWidth,
      y: structureDraft.end.y + perpendicular.y * snappedWidth,
    };
  }

  function snapObjectPosition(point, item, event = {}) {
    if (!state.snapEnabled || event.altKey) return point;
    const step = getSnapStep();
    const snapped = {
      x: Math.round(point.x / step) * step,
      y: Math.round(point.y / step) * step,
    };
    const offsets = getObjectCorners({ ...item, x: 0, y: 0 });
    let nearest = null;
    let nearestDistance = 0.16;
    for (const target of getSnapTargets(item.id)) {
      for (const offset of offsets) {
        const candidate = { x: target.x - offset.x, y: target.y - offset.y };
        const distance = Math.hypot(candidate.x - snapped.x, candidate.y - snapped.y);
        if (distance < nearestDistance) {
          nearest = candidate;
          nearestDistance = distance;
        }
      }
    }
    return nearest || snapped;
  }

  function orientation(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  }

  function isOnSegment(a, b, point) {
    return point.x >= Math.min(a.x, b.x) - 0.000001 &&
      point.x <= Math.max(a.x, b.x) + 0.000001 &&
      point.y >= Math.min(a.y, b.y) - 0.000001 &&
      point.y <= Math.max(a.y, b.y) + 0.000001;
  }

  function segmentsIntersect(a, b, c, d) {
    const abC = orientation(a, b, c);
    const abD = orientation(a, b, d);
    const cdA = orientation(c, d, a);
    const cdB = orientation(c, d, b);
    if (((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) &&
      ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))) return true;
    return (Math.abs(abC) < 0.000001 && isOnSegment(a, b, c)) ||
      (Math.abs(abD) < 0.000001 && isOnSegment(a, b, d)) ||
      (Math.abs(cdA) < 0.000001 && isOnSegment(c, d, a)) ||
      (Math.abs(cdB) < 0.000001 && isOnSegment(c, d, b));
  }

  function isSimplePolygon(points) {
    let doubledArea = 0;
    for (let index = 0; index < points.length; index += 1) {
      const next = points[(index + 1) % points.length];
      doubledArea += points[index].x * next.y - next.x * points[index].y;
    }
    if (Math.abs(doubledArea) < 0.000001) return false;
    for (let first = 0; first < points.length; first += 1) {
      const firstNext = (first + 1) % points.length;
      for (let second = first + 1; second < points.length; second += 1) {
        const secondNext = (second + 1) % points.length;
        if (first === second || firstNext === second || secondNext === first) continue;
        if (segmentsIntersect(points[first], points[firstNext], points[second], points[secondNext])) return false;
      }
    }
    return true;
  }

  function updateBoundaryEdge() {
    const index = selectedBoundaryIndex;
    if (index === null || state.boundary.length < 3) return;
    const length = displayToMeters(Number(elements.edgeLength.value));
    const angle = Number(elements.edgeAngle.value);
    if (!Number.isFinite(length) || length < 0.1 || !Number.isFinite(angle)) {
      edgeEditError = "Enter a length of at least 0.1 m and a valid angle.";
      render();
      return;
    }

    const normalizedAngle = ((angle % 360) + 360) % 360;
    const radians = normalizedAngle * Math.PI / 180;
    const start = state.boundary[index];
    const endIndex = (index + 1) % state.boundary.length;
    const oldEnd = state.boundary[endIndex];
    const nextEnd = {
      x: start.x + Math.cos(radians) * length,
      y: start.y - Math.sin(radians) * length,
    };
    const delta = { x: nextEnd.x - oldEnd.x, y: nextEnd.y - oldEnd.y };
    const proposed = state.boundary.map((point) => ({ ...point }));
    const firstMovedIndex = index === state.boundary.length - 1 ? 0 : endIndex;
    const lastMovedIndex = index === state.boundary.length - 1 ? state.boundary.length - 2 : state.boundary.length - 1;
    for (let pointIndex = firstMovedIndex; pointIndex <= lastMovedIndex; pointIndex += 1) {
      proposed[pointIndex].x += delta.x;
      proposed[pointIndex].y += delta.y;
    }

    if (proposed.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
      edgeEditError = "That change is too large to represent.";
      render();
      return;
    }
    if (!isSimplePolygon(proposed)) {
      edgeEditError = "That change would make the boundary cross itself.";
      render();
      return;
    }

    const unchanged = proposed.every((point, pointIndex) =>
      Math.abs(point.x - state.boundary[pointIndex].x) < 0.000001 &&
      Math.abs(point.y - state.boundary[pointIndex].y) < 0.000001
    );
    if (unchanged) return;
    snapshot();
    state.boundary = proposed;
    normalizePlotCoordinates();
    edgeEditError = "";
    render();
    scheduleSave();
  }

  function getSvgPoint(event) {
    const point = elements.planSvg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(elements.planSvg.getScreenCTM().inverse());
  }

  function svgElement(tag, attributes = {}) {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  function preciseDistance(value) {
    const shown = metersToDisplay(value);
    return `${Number(shown.toFixed(2))} ${state.units === "imperial" ? "ft" : "m"}`;
  }

  function segmentMeasurement(start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const rawAngle = (Math.atan2(-dy, dx) * 180 / Math.PI + 360) % 360;
    const angle = Number(rawAngle.toFixed(1)) % 360;
    return {
      length: Math.hypot(dx, dy),
      angle,
      text: `${preciseDistance(Math.hypot(dx, dy))} · ${angle.toFixed(1)}°`,
    };
  }

  function appendDraftSegment(start, end, scale, live = false, closing = false) {
    const measurement = segmentMeasurement(start, end);
    if (measurement.length < 0.01) return;
    elements.draftLayer.append(svgElement("line", {
      x1: start.x * scale,
      y1: start.y * scale,
      x2: end.x * scale,
      y2: end.y * scale,
      class: closing ? "draft-close-line" : "draft-line",
    }));

    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const normalLength = measurement.length;
    const offset = live ? 0.18 : 0.12;
    const center = {
      x: (start.x + end.x) / 2 - dy / normalLength * offset,
      y: (start.y + end.y) / 2 + dx / normalLength * offset,
    };
    const labelWidth = Math.max(70, measurement.text.length * 6.4 + 14);
    const label = svgElement("g", {
      class: `measurement-label${live ? " is-live" : ""}`,
      transform: `translate(${center.x * scale} ${center.y * scale})`,
    });
    label.append(svgElement("rect", {
      x: -labelWidth / 2,
      y: -11,
      width: labelWidth,
      height: 22,
      rx: 5,
    }));
    const text = svgElement("text", { x: 0, y: 0 });
    text.textContent = measurement.text;
    label.append(text);
    elements.draftLayer.append(label);
  }

  function getStructurePreview(cursor) {
    if (!structureDraft || structureDraft.phase !== "width" || !cursor) return null;
    const start = structureDraft.start;
    const end = structureDraft.end;
    const axisLength = Math.hypot(end.x - start.x, end.y - start.y);
    if (axisLength < 0.01) return null;

    const axis = { x: (end.x - start.x) / axisLength, y: (end.y - start.y) / axisLength };
    const perpendicular = { x: -axis.y, y: axis.x };
    const signedWidth = (cursor.x - end.x) * perpendicular.x + (cursor.y - end.y) * perpendicular.y;
    const side = signedWidth < 0 ? -1 : 1;
    const width = Math.abs(signedWidth);
    const sideVector = { x: perpendicular.x * side, y: perpendicular.y * side };
    const farSideStart = { x: end.x + sideVector.x * width, y: end.y + sideVector.y * width };
    const farSideEnd = { x: start.x + sideVector.x * width, y: start.y + sideVector.y * width };
    const anchor = side < 0 ? farSideEnd : start;

    return {
      axisLength,
      width,
      angle: Math.atan2(axis.y, axis.x) * 180 / Math.PI,
      anchor,
      corners: [start, end, farSideStart, farSideEnd],
    };
  }

  function renderDrawingDraft(scale) {
    if (activeTool === "boundary") {
      for (let index = 1; index < boundaryDraft.length; index += 1) {
        appendDraftSegment(boundaryDraft[index - 1], boundaryDraft[index], scale);
      }
      if (boundaryDraft.length >= 3) {
        appendDraftSegment(boundaryDraft[boundaryDraft.length - 1], boundaryDraft[0], scale, false, true);
      }
      if (boundaryDraft.length && cursorPoint) {
        appendDraftSegment(boundaryDraft[boundaryDraft.length - 1], cursorPoint, scale, true);
      }
      for (const point of boundaryDraft) {
        elements.draftLayer.append(svgElement("circle", {
          cx: point.x * scale,
          cy: point.y * scale,
          r: 5,
          class: "draft-vertex",
        }));
      }
    }

    if (activeTool !== "structure" || !structureDraft) return;
    const start = structureDraft.start;
    if (start) {
      elements.draftLayer.append(svgElement("circle", {
        cx: start.x * scale,
        cy: start.y * scale,
        r: 5,
        class: "draft-vertex",
      }));
    }

    if (structureDraft.phase === "length" && start && cursorPoint) {
      appendDraftSegment(start, cursorPoint, scale, true);
      return;
    }

    if (structureDraft.phase !== "width" || !cursorPoint) return;
    const preview = getStructurePreview(cursorPoint);
    if (!preview) return;
    elements.draftLayer.append(svgElement("polygon", {
      points: preview.corners.map((point) => `${point.x * scale},${point.y * scale}`).join(" "),
      class: "structure-preview",
    }));
    appendDraftSegment(structureDraft.start, structureDraft.end, scale, true);
    appendDraftSegment(preview.corners[1], preview.corners[2], scale, true);
  }

  function render() {
    const scale = 100;
    updateViewBox();
    elements.canvasBackground.setAttribute("fill", "url(#majorGrid)");
    elements.gardenLayer.replaceChildren();
    elements.objectsLayer.replaceChildren();
    elements.draftLayer.replaceChildren();

    if (state.boundary.length >= 3) {
      const polygonPoints = state.boundary.map((point) => `${point.x * scale},${point.y * scale}`).join(" ");
      elements.gardenLayer.append(svgElement("polygon", {
        points: polygonPoints,
        class: "garden-fill",
      }));
      state.boundary.forEach((start, index) => {
        const end = state.boundary[(index + 1) % state.boundary.length];
        const edge = svgElement("g", {
          class: `boundary-edge${selectedBoundaryIndex === index ? " selected" : ""}`,
          "data-edge-index": index,
        });
        edge.append(svgElement("line", {
          x1: start.x * scale,
          y1: start.y * scale,
          x2: end.x * scale,
          y2: end.y * scale,
          class: "boundary-edge-hit",
        }));
        edge.append(svgElement("line", {
          x1: start.x * scale,
          y1: start.y * scale,
          x2: end.x * scale,
          y2: end.y * scale,
          class: "boundary-edge-line",
        }));
        elements.gardenLayer.append(edge);
      });
    }

    for (const item of state.objects) {
      const group = svgElement("g", {
        class: `object-group ${item.kind}${item.id === state.selectedId ? " selected" : ""}`,
        "data-id": item.id,
      });
      const x = item.x * scale;
      const y = item.y * scale;
      const width = item.width * scale;
      const height = item.height * scale;
      const rotation = item.rotation || 0;
      const radians = rotation * Math.PI / 180;
      const centerX = x + Math.cos(radians) * width / 2 - Math.sin(radians) * height / 2;
      const centerY = y + Math.sin(radians) * width / 2 + Math.cos(radians) * height / 2;
      const transform = `translate(${centerX} ${centerY}) rotate(${rotation}) translate(${-width / 2} ${-height / 2})`;
      group.setAttribute("transform", transform);
      group.append(svgElement("rect", {
        x: 0,
        y: 0,
        width,
        height,
        rx: item.kind === "bed" ? 5 : 2,
        class: "object-shape",
      }));

      if (item.kind === "bed") {
        const inner = svgElement("rect", {
          x: Math.min(7, width * 0.08),
          y: Math.min(7, height * 0.1),
          width: Math.max(0, width - Math.min(14, width * 0.16)),
          height: Math.max(0, height - Math.min(14, height * 0.2)),
          rx: 2,
          fill: "url(#bedRows)",
          opacity: 0.65,
          class: "bed-pattern",
        });
        group.append(inner);
      } else {
        group.append(svgElement("path", {
          d: `M${width * 0.12} ${height * 0.37} L${width / 2} ${height * 0.14} L${width * 0.88} ${height * 0.37} M${width * 0.2} ${height * 0.34} V${height * 0.49} H${width * 0.8} V${height * 0.34}`,
          fill: "none",
          stroke: "#9bb0a8",
          "stroke-width": 2,
          "vector-effect": "non-scaling-stroke",
          "pointer-events": "none",
        }));
      }

      if (item.id === state.selectedId) {
        group.append(svgElement("rect", {
          x: -4,
          y: -4,
          width: width + 8,
          height: height + 8,
          rx: 6,
          class: "selection-outline",
        }));
      }

      const label = svgElement("text", {
        x: width / 2,
        y: height / 2 + (item.kind === "structure" ? height * 0.12 : 0),
        class: "object-label",
      });
      label.textContent = item.name;
      group.append(label);
      elements.objectsLayer.append(group);
    }

    renderDrawingDraft(scale);
    elements.emptyCanvas.hidden = state.boundary.length > 0 ||
      state.objects.length > 0 ||
      activeTool !== "select";
    syncControls();
  }

  function syncControls() {
    const selected = state.objects.find((item) => item.id === state.selectedId);
    const selectedEdge = selectedBoundaryIndex === null ? null : state.boundary[selectedBoundaryIndex];
    const plotBounds = state.boundary.length >= 3 ? getBoundaryBounds() : null;
    elements.sidebarRight.classList.toggle("has-selection", Boolean(selected || selectedEdge));
    const unit = state.units === "imperial" ? "ft" : "m";
    elements.unitSelect.value = state.units;
    elements.planName.value = state.name;
    document.querySelectorAll(".unit-label, .item-unit").forEach((label) => {
      label.textContent = `(${unit})`;
    });
    document.querySelectorAll(".input-unit:not(.angle-unit)").forEach((label) => {
      label.textContent = unit;
    });
    elements.summaryWidth.textContent = plotBounds ? formatDistance(plotBounds.width) : "Not drawn";
    elements.summaryHeight.textContent = plotBounds ? formatDistance(plotBounds.height) : "Not drawn";
    elements.summaryItems.textContent = String(state.objects.length);
    elements.addBedButton.disabled = !plotBounds;
    elements.addStructureButton.disabled = !plotBounds;
    elements.addBedButton.title = plotBounds ? "Add a garden bed" : "Draw the plot outline first";
    elements.addStructureButton.title = plotBounds ? "Add a structure" : "Draw the plot outline first";
    elements.emptyDetails.hidden = Boolean(selected || selectedEdge);
    elements.itemDetails.hidden = !selected;
    elements.edgeDetails.hidden = !selectedEdge;
    if (selected) {
      elements.detailTitle.textContent = selected.name;
      elements.detailBadge.textContent = selected.kind === "bed" ? "GARDEN BED" : "STRUCTURE";
      elements.itemName.value = selected.name;
      elements.itemWidth.value = Number(metersToDisplay(selected.width).toFixed(1));
      elements.itemHeight.value = Number(metersToDisplay(selected.height).toFixed(1));
      elements.itemX.value = Number(metersToDisplay(selected.x).toFixed(1));
      elements.itemY.value = Number(metersToDisplay(selected.y).toFixed(1));
      elements.positionNote.textContent = selected.kind === "structure" && selected.rotation
        ? "Position refers to the top-left corner in the structure's rotated frame."
        : "Measured from the top-left corner of your plot.";
    } else if (selectedEdge) {
      const end = state.boundary[(selectedBoundaryIndex + 1) % state.boundary.length];
      const measurement = segmentMeasurement(selectedEdge, end);
      elements.detailTitle.textContent = `Boundary edge ${selectedBoundaryIndex + 1}`;
      elements.detailBadge.textContent = "BOUNDARY";
      elements.edgeLength.value = Number(metersToDisplay(measurement.length).toFixed(2));
      elements.edgeAngle.value = measurement.angle.toFixed(1);
      elements.edgeEditError.textContent = edgeEditError;
      elements.edgeEditError.hidden = !edgeEditError;
    } else {
      elements.detailTitle.textContent = "Your plot";
      elements.detailBadge.textContent = "PLAN";
    }
    elements.snapToggle.classList.toggle("is-active", state.snapEnabled);
    elements.snapToggle.setAttribute("aria-pressed", String(state.snapEnabled));
    elements.snapStepLabel.textContent = state.units === "imperial" ? "4 in" : "10 cm";
    elements.snapToggle.title = `Snap to a ${state.units === "imperial" ? "4 inch" : "10 cm"} grid and nearby plan corners; hold Alt to bypass`;
    const drawing = activeTool === "boundary" || activeTool === "structure";
    elements.drawingHint.hidden = !drawing;
    elements.finishBoundaryButton.hidden = activeTool !== "boundary";
    elements.finishBoundaryButton.disabled = boundaryDraft.length < 3;
    elements.drawingInstruction.textContent = activeTool === "boundary"
      ? "Click each corner of your plot"
      : structureDraft?.phase === "width"
        ? "Click to set the perpendicular width"
        : structureDraft?.start
          ? "Click to set the first edge length and angle"
          : "Click the first corner of the structure";
    const measurement = getLiveMeasurementText();
    elements.measurementReadout.hidden = !measurement;
    elements.measurementReadout.textContent = measurement;
    elements.addStructureButton.classList.toggle("is-drawing", activeTool === "structure");
    elements.addStructureButton.setAttribute("aria-pressed", String(activeTool === "structure"));
    elements.zoomValue.textContent = `${Math.round(zoom * 100)}%`;
  }

  function getLiveMeasurementText() {
    if (activeTool === "boundary" && boundaryDraft.length && cursorPoint) {
      const measurement = segmentMeasurement(boundaryDraft[boundaryDraft.length - 1], cursorPoint);
      return measurement.length >= 0.01 ? `Edge ${measurement.text}` : "";
    }

    if (activeTool !== "structure" || !structureDraft || !cursorPoint) return "";
    if (structureDraft.phase === "length" && structureDraft.start) {
      const measurement = segmentMeasurement(structureDraft.start, cursorPoint);
      return measurement.length >= 0.01 ? `Width ${measurement.text}` : "";
    }

    const preview = getStructurePreview(cursorPoint);
    if (!preview || preview.width < 0.01) return "";
    const widthEnd = preview.corners[2];
    const widthMeasurement = segmentMeasurement(preview.corners[1], widthEnd);
    const lengthMeasurement = segmentMeasurement(structureDraft.start, structureDraft.end);
    return `Width ${lengthMeasurement.text}  ·  Depth ${widthMeasurement.text}`;
  }

  function setTool(tool) {
    activeTool = tool;
    boundaryDraft = [];
    edgeEditError = "";
    if (tool !== "select") {
      state.selectedId = null;
      selectedBoundaryIndex = null;
    }
    structureDraft = tool === "structure"
      ? { phase: "length", start: null, end: null }
      : null;
    cursorPoint = null;
    document.querySelectorAll(".tool-button").forEach((button) => {
      const active = button.dataset.tool === tool;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    updateCanvasCursor();
    render();
  }

  function addObject(kind) {
    if (state.boundary.length < 3) return;
    snapshot();
    const isBed = kind === "bed";
    const width = Math.max(0.2, Math.min(isBed ? 2 : 3, state.width * (isBed ? 0.35 : 0.45)));
    const height = Math.max(0.2, Math.min(isBed ? 1.2 : 2, state.height * (isBed ? 0.35 : 0.45)));
    const object = {
      id: `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind,
      name: isBed ? "Garden bed" : "Greenhouse",
      x: Math.max(0, (state.width - width) / 2),
      y: Math.max(0, (state.height - height) / 2),
      width,
      height,
      rotation: 0,
    };
    if (state.objects.some((item) => item.name === object.name)) {
      const count = state.objects.filter((item) => item.kind === kind).length + 1;
      object.name = isBed ? `Garden bed ${count}` : `Structure ${count}`;
    }
    state.objects.push(object);
    state.selectedId = object.id;
    setTool("select");
    render();
    scheduleSave();
  }

  function finishBoundary() {
    if (boundaryDraft.length < 3) return;
    snapshot();
    state.boundary = boundaryDraft.map((point) => ({ ...point }));
    boundaryDraft = [];
    normalizePlotCoordinates();
    setTool("select");
    scheduleSave();
  }

  function placeStructure(point) {
    const preview = getStructurePreview(point);
    if (!preview || preview.axisLength < 0.2 || preview.width < 0.2) return;
    snapshot();
    const count = state.objects.filter((item) => item.kind === "structure").length;
    state.objects.push({
      id: `structure-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: "structure",
      name: count === 0 ? "Structure" : `Structure ${count + 1}`,
      x: preview.anchor.x,
      y: preview.anchor.y,
      width: preview.axisLength,
      height: preview.width,
      rotation: preview.angle,
    });
    state.selectedId = state.objects[state.objects.length - 1].id;
    structureDraft = null;
    cursorPoint = null;
    setTool("select");
    render();
    scheduleSave();
  }

  function handleDrawingClick(event) {
    const svgPoint = getSvgPoint(event);
    const rawPoint = { x: svgPoint.x / 100, y: svgPoint.y / 100 };
    let point;

    if (activeTool === "boundary") {
      const previous = boundaryDraft[boundaryDraft.length - 1] || null;
      point = snapPoint(rawPoint, previous, event);
      cursorPoint = point;
      if (boundaryDraft.length >= 3 && Math.hypot(point.x - boundaryDraft[0].x, point.y - boundaryDraft[0].y) < 0.001) {
        finishBoundary();
        return;
      }
      if (previous && Math.hypot(point.x - previous.x, point.y - previous.y) < 0.01) return;
      boundaryDraft.push(point);
      render();
      return;
    }

    if (activeTool !== "structure" || !structureDraft) return;
    if (!structureDraft.start) {
      point = snapPoint(rawPoint, null, event);
      structureDraft.start = point;
    } else if (structureDraft.phase === "length") {
      point = snapPoint(rawPoint, structureDraft.start, event);
      if (Math.hypot(point.x - structureDraft.start.x, point.y - structureDraft.start.y) < 0.2) return;
      structureDraft.end = point;
      structureDraft.phase = "width";
    } else {
      point = snapStructureWidth(rawPoint, event);
      placeStructure(point);
      return;
    }
    cursorPoint = point;
    render();
  }

  function clearPlan() {
    const hasPlanContent = state.boundary.length > 0 || state.objects.length > 0;
    const hasDraft = activeTool !== "select" || boundaryDraft.length > 0 || structureDraft !== null;
    if (!hasPlanContent && !hasDraft) return;
    if (hasPlanContent &&
      !window.confirm("Clear the plot boundary and all placed items? Your plan name and units will stay.")) return;
    if (hasPlanContent) snapshot();
    state.boundary = [];
    state.objects = [];
    state.width = 12;
    state.height = 8;
    state.selectedId = null;
    selectedBoundaryIndex = null;
    edgeEditError = "";
    boundaryDraft = [];
    structureDraft = null;
    cursorPoint = null;
    panX = 0;
    panY = 0;
    zoom = 1;
    setTool("select");
    scheduleSave();
  }

  function updateSelected(key, value, convert = false) {
    const selected = state.objects.find((item) => item.id === state.selectedId);
    if (!selected) return;
    const number = Number(value);
    if (!Number.isFinite(number)) return;
    const next = convert ? displayToMeters(number) : number;
    if (selected[key] === next) return;
    snapshot();
    selected[key] = next;
    render();
    scheduleSave();
  }

  function updateViewBox() {
    const width = state.width * 100 / zoom;
    const height = state.height * 100 / zoom;
    const x = (state.width * 100 - width) / 2 + panX;
    const y = (state.height * 100 - height) / 2 + panY;
    elements.planSvg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
    elements.canvasBackground.setAttribute("x", x);
    elements.canvasBackground.setAttribute("y", y);
    elements.canvasBackground.setAttribute("width", width);
    elements.canvasBackground.setAttribute("height", height);
    elements.zoomValue.textContent = `${Math.round(zoom * 100)}%`;
  }

  function setZoom(value) {
    zoom = Math.min(2, Math.max(0.65, value));
    updateViewBox();
  }

  function setZoomAtPoint(value, event) {
    const point = getSvgPoint(event);
    const oldWidth = state.width * 100 / zoom;
    const oldHeight = state.height * 100 / zoom;
    const oldX = (state.width * 100 - oldWidth) / 2 + panX;
    const oldY = (state.height * 100 - oldHeight) / 2 + panY;
    const anchorX = (point.x - oldX) / oldWidth;
    const anchorY = (point.y - oldY) / oldHeight;

    zoom = Math.min(2, Math.max(0.65, value));
    const newWidth = state.width * 100 / zoom;
    const newHeight = state.height * 100 / zoom;
    panX = point.x - anchorX * newWidth - (state.width * 100 - newWidth) / 2;
    panY = point.y - anchorY * newHeight - (state.height * 100 - newHeight) / 2;
    updateViewBox();
  }

  function updateCanvasCursor() {
    elements.planSvg.style.cursor = panState
      ? "grabbing"
      : spacePressed
        ? "grab"
        : activeTool === "select" ? "default" : "crosshair";
  }

  function updateDrawingCursor(event) {
    if (activeTool === "select") return;
    const svgPoint = getSvgPoint(event);
    const rawPoint = { x: svgPoint.x / 100, y: svgPoint.y / 100 };
    if (activeTool === "boundary") {
      cursorPoint = snapPoint(rawPoint, boundaryDraft[boundaryDraft.length - 1] || null, event);
    } else if (structureDraft?.phase === "length" && structureDraft.start) {
      cursorPoint = snapPoint(rawPoint, structureDraft.start, event);
    } else if (structureDraft?.phase === "width") {
      cursorPoint = snapStructureWidth(rawPoint, event);
    } else {
      cursorPoint = rawPoint;
    }
  }

  elements.canvasFrame.addEventListener("wheel", (event) => {
    event.preventDefault();
    const delta = event.deltaY || event.deltaX;
    if (delta !== 0) setZoomAtPoint(zoom * Math.exp(-delta * 0.0005), event);
  }, { passive: false });

  document.querySelectorAll(".tool-button").forEach((button) => {
    button.addEventListener("click", () => setTool(button.dataset.tool));
  });
  elements.addBedButton.addEventListener("click", () => addObject("bed"));
  elements.addStructureButton.addEventListener("click", () => {
    if (state.boundary.length < 3) return;
    state.selectedId = null;
    setTool("structure");
  });
  elements.snapToggle.addEventListener("click", () => {
    snapshot();
    state.snapEnabled = !state.snapEnabled;
    render();
    scheduleSave();
  });
  document.querySelector("#clearButton").addEventListener("click", clearPlan);
  document.querySelector("#startBoundaryButton").addEventListener("click", () => setTool("boundary"));
  elements.finishBoundaryButton.addEventListener("click", finishBoundary);
  elements.cancelDrawingButton.addEventListener("click", () => {
    boundaryDraft = [];
    structureDraft = null;
    cursorPoint = null;
    setTool("select");
  });

  elements.planSvg.addEventListener("pointerdown", (event) => {
    if (event.button === 1 || (event.button === 0 && spacePressed)) {
      panState = {
        startX: event.clientX,
        startY: event.clientY,
        originalPanX: panX,
        originalPanY: panY,
        suppressClick: event.button === 0,
      };
      elements.planSvg.setPointerCapture(event.pointerId);
      updateCanvasCursor();
      event.preventDefault();
      return;
    }
    if (activeTool !== "select") return;
    const edge = event.target.closest("[data-edge-index]");
    if (edge) {
      state.selectedId = null;
      selectedBoundaryIndex = Number(edge.getAttribute("data-edge-index"));
      edgeEditError = "";
      render();
      event.preventDefault();
      return;
    }
    const group = event.target.closest("[data-id]");
    if (group) {
      const id = group.getAttribute("data-id");
      selectedBoundaryIndex = null;
      edgeEditError = "";
      if (state.selectedId !== id) {
        state.selectedId = id;
        render();
      }
      const point = getSvgPoint(event);
      const selected = state.objects.find((item) => item.id === id);
      dragState = {
        id,
        startX: point.x / 100,
        startY: point.y / 100,
        originalX: selected.x,
        originalY: selected.y,
        originalState: JSON.stringify(state),
      };
      elements.planSvg.setPointerCapture(event.pointerId);
      event.preventDefault();
    } else if (state.selectedId) {
      state.selectedId = null;
      selectedBoundaryIndex = null;
      edgeEditError = "";
      render();
    } else if (selectedBoundaryIndex !== null) {
      selectedBoundaryIndex = null;
      edgeEditError = "";
      render();
    }
  });

  elements.planSvg.addEventListener("pointermove", (event) => {
    if (panState) {
      const matrix = elements.planSvg.getScreenCTM();
      if (!matrix) return;
      const deltaX = event.clientX - panState.startX;
      const deltaY = event.clientY - panState.startY;
      panX = panState.originalPanX - deltaX / matrix.a;
      panY = panState.originalPanY - deltaY / matrix.d;
      updateViewBox();
      updateDrawingCursor(event);
      render();
      return;
    }
    if (!dragState) {
      if (activeTool !== "select") {
        updateDrawingCursor(event);
        render();
      }
      return;
    }
    const point = getSvgPoint(event);
    const selected = state.objects.find((item) => item.id === dragState.id);
    if (!selected) return;
    const dx = (point.x / 100 - dragState.startX);
    const dy = (point.y / 100 - dragState.startY);
    const position = snapObjectPosition({
      x: dragState.originalX + dx,
      y: dragState.originalY + dy,
    }, selected, event);
    selected.x = position.x;
    selected.y = position.y;
    render();
    elements.coordinates.textContent = `X ${formatDistance(selected.x)}  ·  Y ${formatDistance(selected.y)}`;
  });

  elements.planSvg.addEventListener("pointerup", () => {
    if (panState) {
      const suppressClick = panState.suppressClick;
      panState = null;
      if (suppressClick) {
        suppressNextClick = true;
        window.setTimeout(() => { suppressNextClick = false; }, 100);
      }
      updateCanvasCursor();
      return;
    }
    if (!dragState) return;
    const selected = state.objects.find((item) => item.id === dragState.id);
    const moved = selected && (selected.x !== dragState.originalX || selected.y !== dragState.originalY);
    if (moved) pushSnapshot(dragState.originalState);
    dragState = null;
    render();
    if (moved) scheduleSave();
  });
  elements.planSvg.addEventListener("pointercancel", () => {
    panState = null;
    dragState = null;
    updateCanvasCursor();
  });

  elements.planSvg.addEventListener("click", (event) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }
    if (activeTool === "boundary" || activeTool === "structure") handleDrawingClick(event);
  });

  elements.itemName.addEventListener("change", () => {
    const selected = state.objects.find((item) => item.id === state.selectedId);
    if (!selected) return;
    const name = elements.itemName.value.trim();
    if (!name || name === selected.name) {
      elements.itemName.value = selected.name;
      return;
    }
    snapshot();
    selected.name = name;
    render();
    scheduleSave();
  });
  elements.itemWidth.addEventListener("change", () => updateSelected("width", elements.itemWidth.value, true));
  elements.itemHeight.addEventListener("change", () => updateSelected("height", elements.itemHeight.value, true));
  elements.itemX.addEventListener("change", () => updateSelected("x", elements.itemX.value, true));
  elements.itemY.addEventListener("change", () => updateSelected("y", elements.itemY.value, true));
  elements.edgeLength.addEventListener("change", updateBoundaryEdge);
  elements.edgeAngle.addEventListener("change", updateBoundaryEdge);
  elements.edgeDetails.addEventListener("submit", (event) => event.preventDefault());

  elements.unitSelect.addEventListener("change", () => {
    snapshot();
    state.units = elements.unitSelect.value;
    render();
    scheduleSave();
  });
  elements.planName.addEventListener("change", () => {
    const name = elements.planName.value.trim();
    if (!name) {
      elements.planName.value = state.name;
      return;
    }
    snapshot();
    state.name = name;
    scheduleSave();
  });

  document.querySelector("#deleteButton").addEventListener("click", () => {
    if (!state.selectedId) return;
    snapshot();
    state.objects = state.objects.filter((item) => item.id !== state.selectedId);
    state.selectedId = null;
    render();
    scheduleSave();
  });

  document.querySelector("#duplicateButton").addEventListener("click", () => {
    const selected = state.objects.find((item) => item.id === state.selectedId);
    if (!selected) return;
    snapshot();
    const duplicate = {
      ...selected,
      id: `${selected.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${selected.name} copy`,
      x: selected.x + 0.35,
      y: selected.y + 0.35,
    };
    state.objects.push(duplicate);
    state.selectedId = duplicate.id;
    render();
    scheduleSave();
  });

  document.querySelector("#undoButton").addEventListener("click", () => {
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify(state));
    restoreSnapshot(undoStack.pop());
    updateHistoryButtons();
  });
  document.querySelector("#redoButton").addEventListener("click", () => {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify(state));
    restoreSnapshot(redoStack.pop());
    updateHistoryButtons();
  });

  document.querySelector("#zoomOutButton").addEventListener("click", () => setZoom(zoom - 0.1));
  document.querySelector("#zoomInButton").addEventListener("click", () => setZoom(zoom + 0.1));
  document.querySelector("#fitButton").addEventListener("click", () => {
    panX = 0;
    panY = 0;
    setZoom(1);
  });
  document.querySelector("#printButton").addEventListener("click", () => window.print());
  document.querySelector("#exportButton").addEventListener("click", () => {
    const copy = elements.planSvg.cloneNode(true);
    copy.querySelector("#draftLayer").replaceChildren();
    copy.setAttribute("xmlns", SVG_NS);
    copy.setAttribute("width", `${state.width * 100}`);
    copy.setAttribute("height", `${state.height * 100}`);
    copy.setAttribute("viewBox", `0 0 ${state.width * 100} ${state.height * 100}`);
    const background = copy.querySelector("#canvasBackground");
    background.setAttribute("x", "0");
    background.setAttribute("y", "0");
    background.setAttribute("width", `${state.width * 100}`);
    background.setAttribute("height", `${state.height * 100}`);
    const exportStyles = document.createElementNS(SVG_NS, "style");
    exportStyles.textContent = `
      .canvas-background { fill: url(#majorGrid); }
      .garden-fill { fill: #f4f6ed; stroke: #77916f; stroke-width: 3; }
      .object-group.bed .object-shape { fill: #e8ebd8; stroke: #9ca47d; stroke-width: 2; }
      .object-group.structure .object-shape { fill: #e2ece9; stroke: #8ca49c; stroke-width: 2; }
      .object-group .object-label { fill: #5d6758; font: 600 12px sans-serif; text-anchor: middle; dominant-baseline: middle; }
      .object-group.structure .object-label { fill: #59736b; }
    `;
    copy.querySelector("defs").append(exportStyles);
    const blob = new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${state.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "plotwise-plan"}.svg`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  document.querySelector("#newPlanButton").addEventListener("click", () => {
    if ((state.objects.length || state.boundary.length) &&
      !window.confirm("Start a fresh plan? Your current plan will be replaced.")) return;
    snapshot();
    state = defaultPlan();
    selectedBoundaryIndex = null;
    edgeEditError = "";
    panX = 0;
    panY = 0;
    zoom = 1;
    render();
    scheduleSave();
  });

  document.addEventListener("keydown", (event) => {
    if (event.code === "Space" && !event.target.matches("input, select, textarea, button")) {
      event.preventDefault();
      spacePressed = true;
      updateCanvasCursor();
      return;
    }
    if (event.target.matches("input, select, textarea")) return;
    if (event.key.toLowerCase() === "v") setTool("select");
    if (event.key === "Escape" && activeTool !== "select") {
      boundaryDraft = [];
      structureDraft = null;
      cursorPoint = null;
      setTool("select");
    }
    if ((event.key === "Delete" || event.key === "Backspace") && state.selectedId) {
      document.querySelector("#deleteButton").click();
    }
  });
  document.addEventListener("keyup", (event) => {
    if (event.code !== "Space") return;
    spacePressed = false;
    updateCanvasCursor();
  });
  window.addEventListener("blur", () => {
    spacePressed = false;
    updateCanvasCursor();
  });

  if (state.boundary.length >= 3) normalizePlotCoordinates();
  render();
  updateHistoryButtons();
})();
