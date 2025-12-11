import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { InteractionManager } from 'three.interactive';
import * as dat from 'dat.gui';
import { GPUComputationRenderer } from 'three/examples/jsm/misc/GPUComputationRenderer.js';

let scene, shaderScene, camera, orthoCamera, renderer, controls, renderTarget;
let interactionManager;
let axisHelper = null;
let gridHelper;
let invisiblePlane;
let cubePositionVariable;
let shaderMaterial;
let useShader = false;

// Global state
let moveForward = false;
let moveBackward = false;
let moveLeft = false;
let moveRight = false;
let isDragging = false;
let isMouseDown = false;
let selectedAxis = null;
let selectedCube = null;
let dragStartPosition = new THREE.Vector3();

async function init() {
    // Create scene
    scene = new THREE.Scene();
    
    // Set up camera
    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(5, 5, 5);
    camera.lookAt(0, 0, 0);
    
    // Set up renderer
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0xcccccc); // Set background color to light gray
    document.body.appendChild(renderer.domElement);

    // Create a separate scene and camera for the full-screen shader
    shaderScene = new THREE.Scene();
    orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    
    // Set up InteractionManager
    interactionManager = new InteractionManager(
        renderer,
        camera,
        renderer.domElement
    );
    // Add OrbitControls
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; // Add smooth damping effect
    controls.dampingFactor = 0.05;

    // Add lights
    const ambientLight = new THREE.AmbientLight(0x404040);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.5);
    scene.add(directionalLight);
    
    // Add a grid
    const gridSize = 100;
    const gridDivisions = 100;
    gridHelper = new THREE.GridHelper(gridSize, gridDivisions);
    scene.add(gridHelper);

    // Add an invisible plane
    const planeGeometry = new THREE.PlaneGeometry(1000, 1000);
    const planeMaterial = new THREE.MeshBasicMaterial({ visible: false });
    invisiblePlane = new THREE.Mesh(planeGeometry, planeMaterial);
    invisiblePlane.rotation.x = -Math.PI / 2; // Rotate to be horizontal
    scene.add(invisiblePlane);

    // Add interaction to the invisible plane
    interactionManager.add(invisiblePlane);
    invisiblePlane.addEventListener('click', onPlaneClick);

    // Add a default cube to the scene
    addCube(new THREE.Vector3(0, 0, 0));
    
    // Update these lines at the end of the init function
    window.addEventListener('keydown', onKeyDown, false);
    window.addEventListener('keyup', onKeyUp, false);
    window.addEventListener('resize', onWindowResize, false);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    
    // Add this line to handle clicks on empty space
    renderer.domElement.addEventListener('click', onBackgroundClick);

    initWebGPU();

    const gui = new dat.GUI();
    const debugFolder = gui.addFolder('Debug');
    debugFolder.add({ logScene: logSceneObjects }, 'logScene');
    debugFolder.add({ useShader: useShader }, 'useShader').onChange((value) => {
        useShader = value;
        updateCubeMaterials();
    });
    debugFolder.open();
}

function logSceneObjects() {
    console.log('Scene objects:');
    scene.traverse((object) => {
        console.log(object.name || 'Unnamed object', object.type, object);
    });
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

// Add this new function
function updateAxisThickness(axis, thickness) {
    const scale = thickness / 0.05; // 0.05 is the original thickness
    if (axis.name === 'x-axis') {
        axis.scale.set(1, scale, scale);
    } else if (axis.name === 'y-axis') {
        axis.scale.set(scale, 1, scale);
    } else {
        axis.scale.set(scale, scale, 1);
    }
}

function addCube(position) {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = useShader ? shaderMaterial : new THREE.MeshPhongMaterial({ color: 0x00ff00 });
    const cube = new THREE.Mesh(geometry, material);
    cube.position.copy(position);
    scene.add(cube);

    // Add interaction to the cube
    interactionManager.add(cube);
    cube.addEventListener('click', (event) => {
        event.stopPropagation();
        showAxisHelper(cube);
    });
}

function showAxisHelper(cube) {
    // Remove existing axis helper if there is one
    if (axisHelper) {
        scene.remove(axisHelper);
    }
    // Create a new axis helper
    axisHelper = new THREE.Group();

    // Create lines for each axis
    const axisLength = 2; // Length of each axis line
    const axisWidth = 0.05; // Width of the line (thickness)

    // X-axis (red)
    const xGeometry = new THREE.BoxGeometry(axisLength, axisWidth, axisWidth);
    const xMaterial = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    const xLine = new THREE.Mesh(xGeometry, xMaterial);
    xLine.position.set(axisLength / 2, 0, 0);
    xLine.name = 'x-axis'; // Add this line

    // Y-axis (green)
    const yGeometry = new THREE.BoxGeometry(axisWidth, axisLength, axisWidth);
    const yMaterial = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
    const yLine = new THREE.Mesh(yGeometry, yMaterial);
    yLine.position.set(0, axisLength / 2, 0);
    yLine.name = 'y-axis'; // Add this line

    // Z-axis (blue)
    const zGeometry = new THREE.BoxGeometry(axisWidth, axisWidth, axisLength);
    const zMaterial = new THREE.MeshBasicMaterial({ color: 0x0000ff });
    const zLine = new THREE.Mesh(zGeometry, zMaterial);
    zLine.position.set(0, 0, axisLength / 2);
    zLine.name = 'z-axis'; // Add this line

    // Add lines to the axis helper group
    axisHelper.add(xLine);
    axisHelper.add(yLine);
    axisHelper.add(zLine);

    // Position the axis helper at the center of the cube
    axisHelper.position.copy(cube.position);

    // Add interaction to axis lines
    [xLine, yLine, zLine].forEach(line => {
        interactionManager.add(line);
        line.addEventListener('mouseover', () => {
            updateAxisThickness(line, 0.1);
        });
        line.addEventListener('mouseout', () => {
            updateAxisThickness(line, 0.05);
        });

        // Update the mousedown event
        line.addEventListener('mousedown', (event) => {
            event.stopPropagation();
            isDragging = true;
            selectedAxis = line.name.charAt(0); // 'x', 'y', or 'z'
            selectedCube = cube;
            dragStartPosition.copy(cube.position);
            controls.enabled = false; // Disable OrbitControls
        });
    });

    // Add the axis helper to the scene
    scene.add(axisHelper);
}

function onKeyDown(event) {
    switch (event.key) {
        case 'ArrowUp':
            moveForward = true;
            break;
        case 'ArrowDown':
            moveBackward = true;
            break;
        case 'ArrowLeft':
            moveLeft = true;
            break;
        case 'ArrowRight':
            moveRight = true;
            break;
    }
}

function onKeyUp(event) {
    switch (event.key) {
        case 'ArrowUp':
            moveForward = false;
            break;
        case 'ArrowDown':
            moveBackward = false;
            break;
        case 'ArrowLeft':
            moveLeft = false;
            break;
        case 'ArrowRight':
            moveRight = false;
            break;
    }
}

function animate(time) {
    requestAnimationFrame(animate);

    const timeInSeconds = time * 0.001;
    
    controls.update();

    // Update this block before rendering
    const moveDistance = 0.05;
    if (moveForward) camera.translateZ(-moveDistance);
    if (moveBackward) camera.translateZ(moveDistance);
    if (moveLeft) camera.translateX(-moveDistance);
    if (moveRight) camera.translateX(moveDistance);

    if (useShader) {
        // Update shader uniforms
        shaderMaterial.uniforms.time.value = timeInSeconds;
        shaderMaterial.uniforms.resolution.value.set(window.innerWidth, window.innerHeight);
        shaderMaterial.uniforms.sceneTexture.value = renderTarget.texture;
        
        // Render the shader scene to the screen
        renderer.render(shaderScene, orthoCamera);
    } else {
        interactionManager.update();
        renderer.render(scene, camera);
    }
}

// Replace onGridClick with onPlaneClick
function onPlaneClick(event) {
    // Create a raycaster
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    // Calculate mouse position in normalized device coordinates
    mouse.x = (event.originalEvent.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.originalEvent.clientY / window.innerHeight) * 2 + 1;

    // Update the raycaster with the camera and mouse position
    raycaster.setFromCamera(mouse, camera);

    // Calculate the intersection with the invisible plane
    const intersects = raycaster.intersectObject(invisiblePlane);

    if (intersects.length > 0) {
        const intersectionPoint = intersects[0].point;
        addCube(intersectionPoint);
    }
}

function onBackgroundClick(event) {
}

// Add these new functions
function onMouseMove(event) {
    if (isDragging && selectedCube && selectedAxis) {
        const movementDistance = (event.movementX + event.movementY) * 0.01;
        const movement = new THREE.Vector3();
        
        switch (selectedAxis) {
            case 'x':
                movement.x = movementDistance;
                break;
            case 'y':
                movement.y = -movementDistance;
                break;
            case 'z':
                movement.z = -movementDistance; 
                break;
        }

        selectedCube.position.add(movement);
        axisHelper.position.copy(selectedCube.position);
    }
}

function onMouseUp() {
    isDragging = false;
    isMouseDown = false;
    selectedAxis = null;
    selectedCube = null;
    controls.enabled = true; // Re-enable OrbitControls
}

function initWebGPU() {
    shaderMaterial = new THREE.ShaderMaterial({
        vertexShader: document.getElementById('vertexshader').textContent,
        fragmentShader: document.getElementById('fragmentshader').textContent,
        uniforms: {
            time: { value: 0 },
            resolution: { value: new THREE.Vector2() },
            sceneTexture: { value: new THREE.Texture() },
        },
    });

    const geometry = new THREE.PlaneGeometry(2, 2);
    const fullScreenQuad = new THREE.Mesh(geometry, shaderMaterial);
    shaderScene.add(fullScreenQuad);
}

function updateCubeMaterials() {
    scene.traverse((object) => {
        if (object instanceof THREE.Mesh && object.geometry instanceof THREE.BoxGeometry) {
            object.material = useShader ? shaderMaterial : new THREE.MeshPhongMaterial({ color: 0x00ff00 });
        }
    });
}

init();
animate();
