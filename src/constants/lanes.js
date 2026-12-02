export const LANE_COLORS = {
	"class 1": "#28a745", // Green
	"class 2": "#dc3545", // Red
	"class 3": "#475569", // Slate / Grey
	"class 4": "#8b5cf6", // Purple
};

export function getLaneColor(type) {
	return LANE_COLORS[type] || "#cbd5e1";
}
