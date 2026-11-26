import { Circle, Layer, Line, Rect, Stage, Text } from 'react-konva';
import { useGardenStore } from './store/useGardenStore';
import type { ZoneKind } from './types/garden';

const scale = 0.4;

const zoneColors: Record<ZoneKind, string> = {
  grass: '#b9d98a',
  flowerbed: '#8b5e3c',
  path: '#d8d2c2',
  soil: '#74543a',
  water: '#77b7d8',
  paved: '#b8b5ad',
};

export default function App() {
  const plan = useGardenStore((state) => state.plan);

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <h1>Garden Planner</h1>
          <p>Sketch your garden, place plants, and preview the seasons.</p>
        </div>
        <div className="plan-meta">
          <span>{plan.name}</span>
          <span>{plan.widthCm} × {plan.heightCm} cm</span>
        </div>
      </header>

      <section className="workspace">
        <aside className="sidebar">
          <h2>Layers</h2>
          <ul>
            <li>Zones: {plan.zones.length}</li>
            <li>Plants: {plan.plants.length}</li>
          </ul>
          <button type="button" disabled>Add plant</button>
          <button type="button" disabled>Draw zone</button>
        </aside>

        <div className="canvas-shell">
          <Stage width={plan.widthCm * scale} height={plan.heightCm * scale}>
            <Layer>
              <Rect
                width={plan.widthCm * scale}
                height={plan.heightCm * scale}
                fill="#f6f3e8"
                stroke="#315b35"
                strokeWidth={2}
              />
              {plan.zones.map((zone) => (
                <Line
                  key={zone.id}
                  points={zone.points.flatMap((point) => [point.x * scale, point.y * scale])}
                  closed
                  fill={zoneColors[zone.kind]}
                  opacity={0.85}
                  stroke="#315b35"
                  strokeWidth={1}
                />
              ))}
              {plan.plants.map((plant) => (
                <Circle
                  key={plant.id}
                  x={plant.xCm * scale}
                  y={plant.yCm * scale}
                  radius={plant.radiusCm * scale}
                  fill="#e05d55"
                  stroke="#7a2f2a"
                  strokeWidth={1}
                />
              ))}
              <Text text="Plan canvas" x={16} y={16} fill="#315b35" fontSize={18} />
            </Layer>
          </Stage>
        </div>
      </section>
    </main>
  );
}
