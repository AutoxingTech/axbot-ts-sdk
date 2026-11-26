// Copyright (c) 2026 Autoxing Technology
// SPDX-License-Identifier: MIT

/**
 * WsEventEmitter - Reference-counted WebSocket topic event emitter
 *
 * For non-latched topics where subscribers only want new messages (not cached data).
 * Automatically manages topic subscription:
 * - Adds topic to enabled list when first subscriber attaches
 * - Removes topic from enabled list when last subscriber leaves
 *
 * Usage:
 *   const emitter = new WsEventEmitter<MyMsgType>('/my_topic');
 *
 *   // In React component:
 *   useEffect(() => {
 *     return emitter.subscribe((msg) => { ... });
 *   }, []);
 */

import { wsClient } from './ws';

type EventHandler<T> = (data: T) => void;

// Track which topics have active emitter subscriptions
const subscribedTopics = new Set<string>();

// A topic can be held by several emitter instances at once, so the global set is
// reference counted; only the last release may disable the topic on the wire.
const emitterTopicRefs = new Map<string, number>();

function retainEmitterTopic(topic: string): void {
  emitterTopicRefs.set(topic, (emitterTopicRefs.get(topic) ?? 0) + 1);
  subscribedTopics.add(topic);
}

function releaseEmitterTopic(topic: string): void {
  const remaining = (emitterTopicRefs.get(topic) ?? 1) - 1;
  if (remaining > 0) {
    emitterTopicRefs.set(topic, remaining);
    return;
  }
  emitterTopicRefs.delete(topic);
  subscribedTopics.delete(topic);
}

/**
 * Get list of topics that have active emitter subscriptions.
 */
export function getEmitterSubscribedTopics(): string[] {
  return Array.from(subscribedTopics);
}

/**
 * Event emitter for WebSocket topics with automatic topic enable/disable.
 * Does NOT cache messages - pure event-based delivery.
 */
export class WsEventEmitter<T> {
  private handlers = new Set<EventHandler<T>>();
  private wsHandler: ((payload: T) => void) | null = null;
  private wsUnsubscribe: (() => void) | null = null;

  constructor(private topic: string) { }

  /**
   * Subscribe to events. Automatically enables topic when first subscriber attaches.
   * @param handler Callback invoked when new message arrives
   * @returns Unsubscribe function for use in React useEffect cleanup
   */
  subscribe(handler: EventHandler<T>): () => void {
    const isFirst = this.handlers.size === 0;
    this.handlers.add(handler);

    if (isFirst) {
      // First subscriber - register WS handler and add topic to enabled list
      this.wsHandler = (payload: T) => this.dispatch(payload);
      this.wsUnsubscribe = wsClient.onTopic(this.topic, this.wsHandler);
      retainEmitterTopic(this.topic);
      wsClient.syncTopics();
    }

    // Return cleanup function
    return () => this.unsubscribe(handler);
  }

  private unsubscribe(handler: EventHandler<T>): void {
    this.handlers.delete(handler);

    if (this.handlers.size === 0 && this.wsUnsubscribe) {
      // Last subscriber left - unregister WS handler and remove from enabled list
      this.wsUnsubscribe();
      this.wsUnsubscribe = null;
      this.wsHandler = null;
      releaseEmitterTopic(this.topic);
      wsClient.syncTopics();
    }
  }

  private dispatch(data: T): void {
    for (const handler of this.handlers) {
      try {
        handler(data);
      } catch (e) {
        console.error(`WsEventEmitter handler error for ${this.topic}:`, e);
      }
    }
  }

  /**
   * Get current subscriber count (for debugging)
   */
  get subscriberCount(): number {
    return this.handlers.size;
  }

  /**
   * Get topic name
   */
  get topicName(): string {
    return this.topic;
  }
}

// ============================================================
// Pre-defined emitters for common non-latched topics
// ============================================================

import {
  GlobalPositioningStateMsg,
  SlamStateMsg,
  DetailedBatteryStateMsg,
  JackStateMsg,
  ImuStateMsg,
  PushHandleStateMsg,
  SemanticPointsMsg,
  PointCloudMsg,
  ProtoMessage,
  V2xHealthStateMsg,
  TowingStateMsg,
  LandmarksMsg,
  DevPvtMsg,
  TrackedPoseMsg,
  PlanningStateMsg,
  TwistFeedbackMsg,
  ActionMsg,
  LocalPathMsg,
  NearbyRobotsMsg,
  ConstraintListMsg,
  OccupancyGridMsg,
  MotionMetricsMsg,
  RgbCameraData,
  RgbCameraRawMsg,
  CollectedBarcodeMsg,
  BumperStateMsg,
  MastStateMsg,
  AppEventMsg,
  SubmapListMsg,
  IoBoardStateMsg,
  DepthCameraImageMsg,
  FusedSensorStateMsg,
  RackStatesMsg,
  MobileNetworkStateMsg,
  VideoDataMsg,
  Detection2DArrayMsg,
} from './msgs';
import { ax_proto_msgs } from './proto/generated.js';

const laserScanEventsByTopic = new Map<string, WsEventEmitter<PointCloudMsg>>();
const LASER_SCAN_TOPIC_PATTERN = /^\/(?:[^/]+\/)*[^/]+_laser_[23]d\/scan$/;
const HORIZONTAL_LASER_SCAN_TOPIC = '/horizontal_laser_2d/scan';
const depthCameraPoints2EventsByTopic = new Map<string, WsEventEmitter<PointCloudMsg>>();
const depthCameraImageEventsByTopic = new Map<string, WsEventEmitter<DepthCameraImageMsg>>();
const DEPTH_CAMERA_POINTS2_PATTERN = /^\/depth_camera\/[^/]+\/points2$/;
const DEPTH_CAMERA_IMAGE_PATTERN = /^\/depth_camera\/[^/]+\/image$/;

export function isDynamicLaserScanTopic(topic: string): boolean {
  return topic !== HORIZONTAL_LASER_SCAN_TOPIC && LASER_SCAN_TOPIC_PATTERN.test(topic);
}

/** Get the cached event emitter for a dynamically discovered laser scan topic. */
export function getLaserScanEvents(topic: string): WsEventEmitter<PointCloudMsg> {
  if (!isDynamicLaserScanTopic(topic)) {
    throw new Error(`Unsupported dynamic laser scan topic: ${topic}`);
  }

  let events = laserScanEventsByTopic.get(topic);
  if (!events) {
    events = new WsEventEmitter<PointCloudMsg>(topic);
    laserScanEventsByTopic.set(topic, events);
  }
  return events;
}

export function isDynamicDepthCameraPoints2Topic(topic: string): boolean {
  return DEPTH_CAMERA_POINTS2_PATTERN.test(topic);
}

export function getDepthCameraPoints2Events(topic: string): WsEventEmitter<PointCloudMsg> {
  if (!isDynamicDepthCameraPoints2Topic(topic)) {
    throw new Error(`Unsupported dynamic depth camera point cloud topic: ${topic}`);
  }

  let events = depthCameraPoints2EventsByTopic.get(topic);
  if (!events) {
    events = new WsEventEmitter<PointCloudMsg>(topic);
    depthCameraPoints2EventsByTopic.set(topic, events);
  }
  return events;
}

export function isDynamicDepthCameraImageTopic(topic: string): boolean {
  return DEPTH_CAMERA_IMAGE_PATTERN.test(topic);
}

export function getDepthCameraImageEvents(topic: string): WsEventEmitter<DepthCameraImageMsg> {
  if (!isDynamicDepthCameraImageTopic(topic)) {
    throw new Error(`Unsupported dynamic depth camera image topic: ${topic}`);
  }

  let events = depthCameraImageEventsByTopic.get(topic);
  if (!events) {
    events = new WsEventEmitter<DepthCameraImageMsg>(topic);
    depthCameraImageEventsByTopic.set(topic, events);
  }
  return events;
}

/** Global positioning state events (auto-relocate) */
export const globalPositioningEvents = new WsEventEmitter<GlobalPositioningStateMsg>(
  '/global_positioning_state',
);

/** SLAM state events */
export const slamStateEvents = new WsEventEmitter<SlamStateMsg>('/slam/state');

/** Submap list events (cartographer submap poses + versions). PNG textures
 * are fetched separately via the HTTP gateway (see RFC-4). */
export const submapListEvents = new WsEventEmitter<SubmapListMsg>('/submap_list');

/** Detailed battery state events */
export const detailedBatteryStateEvents = new WsEventEmitter<DetailedBatteryStateMsg>(
  '/detailed_battery_state',
);

/** Jack state events */
export const jackStateEvents = new WsEventEmitter<JackStateMsg>('/jack_state');

/** IMU state events */
export const imuStateEvents = new WsEventEmitter<ImuStateMsg>('/imu_state');

/** Push handle state events */
export const pushHandleStateEvents = new WsEventEmitter<PushHandleStateMsg>('/push_handle_state');

/** Towing state events */
export const towingStateEvents = new WsEventEmitter<TowingStateMsg>('/towing_state');

/** CHC NavState (GNSS/INS) events */
export const devPvtEvents = new WsEventEmitter<DevPvtMsg>('/devpvt');

/** Collected barcode events */
export const collectedBarcodeEvents = new WsEventEmitter<CollectedBarcodeMsg>('/collected_barcode');

/** Bumper state events */
export const bumperStateEvents = new WsEventEmitter<BumperStateMsg>('/bumper_state');

/** Mast state events */
export const mastStateEvents = new WsEventEmitter<MastStateMsg>('/mast_state');

export const appEvents = new WsEventEmitter<AppEventMsg>('/app_events');

/** IO board state events */
export const ioBoardStateEvents = new WsEventEmitter<IoBoardStateMsg>('/raw_io_board_state');

/** Fused sensor state events (slipping, collision, odometry source) */
export const fusedSensorStateEvents = new WsEventEmitter<FusedSensorStateMsg>(
  '/fused_sensor_state',
);

/**
 * 2D detections — oriented boxes with optional predicted trajectories, in the
 * frame named by the message header. Debug/diagnostic topic, so it is only
 * subscribed while a consumer asks for it.
 */
export const detection2dEvents = new WsEventEmitter<Detection2DArrayMsg>(
  '/lidar_detected_objects',
);

/**
 * Detected rack states — realtime observations of racks nearby, typically 1–2 Hz.
 * NOT latched. Each message contains only racks currently observed by the robot's sensors.
 * Accumulated into /map_rack_states by the backend.
 */
export const detectedRackStatesEvents = new WsEventEmitter<RackStatesMsg>(
  '/detected_rack_states',
);

/** Semantic points events (for SemanticPointCloudRenderer) */
export const semanticPointsEvents = new WsEventEmitter<
  SemanticPointsMsg | ProtoMessage<ax_proto_msgs.IPointCloud>
>('/semantic_points');

/** Scan matched points events */
export const scanMatchedPointsEvents = new WsEventEmitter<PointCloudMsg>('/scan_matched_points2');

/** Horizontal 2D laser matched points events */
export const horizontalLaser2dMatchedEvents = new WsEventEmitter<PointCloudMsg>(
  '/horizontal_laser_2d/matched',
);

/** Left 2D laser matched points events */
export const leftLaser2dMatchedEvents = new WsEventEmitter<PointCloudMsg>('/left_laser_2d/matched');

/** RB 2D laser matched points events */
export const rbLaser2dMatchedEvents = new WsEventEmitter<PointCloudMsg>('/rb_laser_2d/matched');

/** Front 2D laser matched points events */
export const frontLaser2dMatchedEvents = new WsEventEmitter<PointCloudMsg>('/front_laser_2d/matched');

/** Bottom 2D laser matched points events */
export const bottomLaser2dMatchedEvents = new WsEventEmitter<PointCloudMsg>('/bottom_laser_2d/matched');

/** Right 2D laser matched points events */
export const rightLaser2dMatchedEvents = new WsEventEmitter<PointCloudMsg>(
  '/right_laser_2d/matched',
);

/** Depth camera matched points — forward */
export const matchedDepthPointsForwardEvents = new WsEventEmitter<PointCloudMsg>(
  '/matched_depth_points/forward',
);

/** Depth camera matched points — downward */
export const matchedDepthPointsDownwardEvents = new WsEventEmitter<PointCloudMsg>(
  '/matched_depth_points/downward',
);

/** Depth camera matched points — upward */
export const matchedDepthPointsUpwardEvents = new WsEventEmitter<PointCloudMsg>(
  '/matched_depth_points/upward',
);

/** Depth camera matched points — backward */
export const matchedDepthPointsBackwardEvents = new WsEventEmitter<PointCloudMsg>(
  '/matched_depth_points/backward',
);

/** Depth camera matched points — leftward */
export const matchedDepthPointsLeftwardEvents = new WsEventEmitter<PointCloudMsg>(
  '/matched_depth_points/leftward',
);

/** Depth camera matched points — rightward */
export const matchedDepthPointsRightwardEvents = new WsEventEmitter<PointCloudMsg>(
  '/matched_depth_points/rightward',
);

/** Planning state events */
export const planningStateEvents = new WsEventEmitter<PlanningStateMsg>('/planning_state');

/** V2X health state events */
export const v2xHealthStateEvents = new WsEventEmitter<V2xHealthStateMsg>('/v2x_health_state');

/** Landmarks events (for LandmarkRenderer) */
export const landmarksEvents = new WsEventEmitter<LandmarksMsg>('/landmarks');

/** Tracked pose events */
export const trackedPoseEvents = new WsEventEmitter<TrackedPoseMsg>('/tracked_pose');

/** Horizontal 2D laser scan events (binary protobuf) */
export const horizontalLaser2dScanEvents = new WsEventEmitter<PointCloudMsg>(
  '/horizontal_laser_2d/scan',
);

/** Terrain scan events */
export const terrainScanEvents = new WsEventEmitter<PointCloudMsg>('/terrain_scan');

/** Ultrasonic echo point cloud events */
export const ultrasonicEchoesEvents = new WsEventEmitter<PointCloudMsg>('/ultrasonic_echoes/points2');

/** Twist feedback events */
export const twistFeedbackEvents = new WsEventEmitter<TwistFeedbackMsg>('/twist_feedback');

export const actionEvents = new WsEventEmitter<ActionMsg>('/action');

/**
 * Specialized event emitter for RGB camera topics.
 *
 * Normalizes both wire formats to RgbCameraData before dispatching: a legacy JSON
 * frame carries base64, a protobuf VideoData frame carries the bytes already.
 *
 * Exported so callers can subscribe to camera topics discovered at runtime
 * (e.g. from the published topic list) instead of a fixed emitter constant.
 */
export class RgbCameraEventEmitter {
  private handlers = new Set<EventHandler<RgbCameraData>>();
  private wsUnsubscribe: (() => void) | null = null;

  constructor(private topic: string) { }

  subscribe(handler: EventHandler<RgbCameraData>): () => void {
    const isFirst = this.handlers.size === 0;
    this.handlers.add(handler);

    if (isFirst) {
      this.wsUnsubscribe = wsClient.onTopic(this.topic, (payload: any) => {
        try {
          let obj: any = payload;
          if (typeof payload === 'string') {
            try {
              obj = JSON.parse(payload);
            } catch {
              return;
            }
          }
          const data = new RgbCameraData(obj as RgbCameraRawMsg | VideoDataMsg);
          for (const h of this.handlers) {
            try {
              h(data);
            } catch (e) {
              console.error(`RgbCameraEventEmitter handler error for ${this.topic}:`, e);
            }
          }
        } catch (e) {
          console.error('Error processing camera message:', e);
        }
      });
      retainEmitterTopic(this.topic);
      wsClient.syncTopics();
    }

    return () => {
      this.handlers.delete(handler);
      if (this.handlers.size === 0 && this.wsUnsubscribe) {
        this.wsUnsubscribe();
        this.wsUnsubscribe = null;
        releaseEmitterTopic(this.topic);
        wsClient.syncTopics();
      }
    };
  }
}

/** Low-resolution costmap events */
export const lowResCostmapEvents = new WsEventEmitter<OccupancyGridMsg>('/maps/5cm/1hz');

/** High-resolution costmap events */
export const highResCostmapEvents = new WsEventEmitter<OccupancyGridMsg>('/maps/1cm/1hz');

/** Motion metrics events */
export const motionMetricsEvents = new WsEventEmitter<MotionMetricsMsg>('/motion_metrics');

/** Local path events */
export const localPathEvents = new WsEventEmitter<LocalPathMsg>('/local_path');

/** Nearby robots events */
export const nearbyRobotsEvents = new WsEventEmitter<NearbyRobotsMsg>('/nearby_robots');

/** SLAM constraint list events */
export const constraintListEvents = new WsEventEmitter<ConstraintListMsg>('/constraint_list');

/** Mobile network state events */
export const mobileNetworkStateEvents = new WsEventEmitter<MobileNetworkStateMsg>(
  '/mobile_network_state',
);

/** RGB camera events */
export const rgbCameraFrontEvents = new RgbCameraEventEmitter('/rgb_cameras/front/video');
export const rgbCameraBackEvents = new RgbCameraEventEmitter('/rgb_cameras/back/video');
export const rgbCameraFrontAugmentedEvents = new RgbCameraEventEmitter(
  '/rgb_cameras/front_augmented/video',
);

/** Fork-right RGB camera events (non-latched, unthrottled video data via protobuf) */
export const rgbCameraForkRightVideoEvents = new WsEventEmitter<VideoDataMsg>(
  '/rgb_cameras/fork_right/video',
);
