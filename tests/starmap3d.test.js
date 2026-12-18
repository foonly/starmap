import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createHaloMesh } from "../src/utils/starmap3d.js";

describe("createHaloMesh", () => {
	it("orients the halo plane toward the camera position even when off-center and under a rotated parent", () => {
		const camera = new THREE.PerspectiveCamera(45, 16 / 9, 1, 1000);
		camera.position.set(0, 0, 50);
		camera.lookAt(0, 0, 0);
		camera.updateMatrixWorld();

		const parent = new THREE.Group();
		parent.position.set(35, 8, 0);
		parent.rotation.set(0.4, 1.1, -0.2);

		const haloSize = 42;
		const halo = createHaloMesh({
			map: null,
			color: 0xffaa44,
			opacity: 0.8,
			size: haloSize,
		});
		parent.add(halo);
		parent.updateMatrixWorld(true);

		halo.onBeforeRender(null, null, camera);

		const worldPos = new THREE.Vector3().setFromMatrixPosition(halo.matrixWorld);
		const worldScale = new THREE.Vector3().setFromMatrixScale(halo.matrixWorld);
		const haloNormal = new THREE.Vector3()
			.setFromMatrixColumn(halo.matrixWorld, 2)
			.normalize();
		const expectedNormal = new THREE.Vector3()
			.subVectors(camera.position, worldPos)
			.normalize();

		assert.ok(worldPos.distanceTo(parent.position) < 1e-6);
		assert.ok(Math.abs(worldScale.x - haloSize) < 1e-6);
		assert.ok(Math.abs(worldScale.y - haloSize) < 1e-6);
		assert.ok(
			haloNormal.dot(expectedNormal) > 0.999999,
			`Expected halo normal to face camera position (dot=${haloNormal.dot(expectedNormal)})`,
		);
	});
});
