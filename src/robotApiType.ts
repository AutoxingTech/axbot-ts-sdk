// Copyright (c) 2026 Autoxing Technology
// SPDX-License-Identifier: MIT

export interface StartMappingRequest {
  continue_mapping?: boolean;
  start_pose_type?: 'zero' | 'current_pose';
}

export interface StopMappingRequest {
  state: 'finished' | 'cancelled';
  new_map_only?: boolean;
}

export interface RobotCaps {
  /** Supports POST /maps/{id} with carto_map_filename or occupancy_grid_filename. */
  mapUpdateWithFile?: boolean;

  supportsImuRecalibrateService?: boolean;
  supportsShutdownService?: boolean;
  supportsRestartService?: boolean;
  supportsResetOccupancyGridService?: boolean;

  supportsImuRecalibrationFeedback?: boolean;
  supportsSetControlModeService?: boolean;
  supportsSetEmergencyStopService?: boolean;
  supportsWheelStateTopic?: boolean;
  supportsWsV2?: boolean;
  supportsRgbCamera?: boolean;
  supportsExternalRgbCamera?: boolean;

  supportsWakeUpDevice?: boolean; // supports /services/wake_up_device
  supportsCalibrateImuPose?: boolean; // supports /services/imu/recalibrate with { "calibrate_pose": true }
  supportsInitialPositionAdjustment?: boolean; // supports POST /chassis/pose with { "adjust_position": true }
  supportsCleanDiskService?: boolean; // supports GET/POST /services/clean_disk.
  supportsMonitorRecheckErrors?: boolean; // supports POST /services/monitor_recheck_errors
  supportsCalibrateDepthCameras?: boolean; // supports POST /services/calibrate_depth_cameras
  combineImuBiasAndPoseCalibration?: boolean; // since 2.4.0. REST API /imu/recalibrate 位姿矫正，也会矫正 bias
  supportsGyroscopeScaleCalibration?: boolean; // since 2.5.0. Supports `POST /services/calibrate_gyro_scale`

  // since 2.5.0. Supports `GET/POST /device/params/dev|prod|dynamic`.
  // `GET /device/info` has "/device/param_tags" property.
  supportsParamFiles?: boolean;

  supportsImuBiasTemperatureCurve?: boolean; // since 2.5.0. Supports`GET /device/imu_bias_temperature_curve`

  supportsAppStore?: boolean; // since 2.5.0. Supports '/app_store'
  supportsForklift?: boolean;
  forkliftPalletJack?: boolean; // 叉车细分：地牛叉车
  forkliftStacking?: boolean; // 叉车细分：堆垛叉车
  forkliftCrawler?: boolean; // 叉车细分：潜伏式叉车
  forkliftCounterbalance?: boolean; // 叉车细分：平衡重叉车

  // since 2.5.0. Supports `GET/PUT/DELETE /device/usb_devices/saved`,
  // `GET /device/usb_devices`, `POST /services/reset_usb_devices`
  supportsUsbDevices?: boolean;

  // since 2.5.0. Clear alert caused by system shutdown unexpectedly.
  // `POST /services/clear_system_shutdown_unexpectedly`
  supportsClearSystemDownExpectedly?: boolean;

  // since 2.5.0. `GET/DELETE /core_dumps`, `GET/DELETE /core_dumps/xxx.log`,
  supportsCoreDumps?: boolean;

  // since 2.6.2. Support topic such as '/map_v2'.
  supportsCachedTopics?: boolean;

  // since 2.7. Support jack device
  supportsJack?: boolean;
  // 潜伏式
  supportsCrawling?: boolean;

  supportsDynamicFootprints?: boolean;
  supportsStepTime?: boolean;

  // since 2.7. Support all-time recording bags
  supportsBags?: boolean;
  supportsEnableTopicList?: boolean;

  // since 2.8. Support /semantic_points for point cloud
  supportsSemanticPoints?: boolean;

  supportsChunkedVideoDownload?: boolean;
  // since 2.9. Support API of /system/settings
  supportsSystemSettings?: boolean;

  // since 2.11. Support service /calibrate_depth_camera_masks
  supportsDepthCameraMasks?: boolean;

  // since 2.11. Support service start/stop_collecting_landmarks
  supportsCollectingLandmarks?: boolean;

  // since 2.11. Support bag playback
  supportsBagPlayer?: boolean;

  // since 2.12. Support /device/sensors
  supportsSensorList?: boolean;
  noManualMode?: boolean; // since 2.12. No manual mode.

  // since 2.13. Support service calibrate_lidar_yaws.
  supportsLidarYawCalibration?: boolean;

  // since 2.14.0
  supportsTowing?: boolean;

  // Supports POST /services/jack_self_check
  supportsJackCheck?: boolean;

  // Supports POST /services/calibrate_duo_lidar_poses
  supportsDuoLidar?: boolean;

  // Supports POST /services/calibrate_head_lidar_pose
  headLidar?: boolean;

  // Supports POST /services/calibrate_rear_lidar_pose
  rearLidar?: boolean;

  // Supports POST /services/calibrate_top_lidar_pose
  topLidar?: boolean;

  // Supports GET /ros/bag-player/{folder}/{file}/meta|index|messages
  bagStreaming: boolean;
}

export interface DeviceInfo {
  rosversion?: string;
  rosdistro?: string;
  axbot_version: string;
  device: {
    model: string;
    sn: string;
    name: string;
    nickname?: string;
    hardware?: any;
    param_tags?: {
      dev: string[];
      prod: string[];
    };
  };
  baseboard: {
    firmware_version: string;
  };
  wheel_control: {
    firmware_version: string;
  };
  bottom_sensor_pack?: {
    firmware_version: string;
  };
  depth_camera?: {
    firmware_version: string;
  };
  robot: {
    footprint: number[][];
    inscribed_radius: number;
    height: number;
    thickness: number;
    wheel_distance: number;
    width: number;
    charge_contact_position?: string; // deprecated, use `charge_contact.pose_2d` instead
    charge_contact?: { pose_2d: [number, number, number]; size?: [number, number] };
  };
  caps: RobotCaps;
  remote_params?: {
    tags: string[];
  };

  // Each Gitinfo item contains "module [SHA] log".
  // like "platform-build [8a10e24] Merge branch 'action_publisher'"
  gitinfo: string[];
}

export interface BriefDeviceInfo {
  // Add more specific fields if needed
  [key: string]: any;
}

export interface WifiNetwork {
  ssid: string;
  bss: string;
  rssi: number;
  open: boolean;
}

export interface SensorsList {
  depth_cameras?: { name: string; depth_image_topic: string }[];
  laser_scanners?: { name: string; scan_topic: string }[];
  rgb_cameras?: { name: string; image_topic: string }[];
}

export interface UsbDevice {
  vendor_product: string;
  sn: string;
  alias: string;
  description: string;
  bind: string;
  bus_id: number;
  dev_id: number;
  port: number;
  full_port: string;
  level: number;
  children?: UsbDevice[];
}

export interface BootProgressLog {
  stamp: number;
  progress: number;
  msg: string;
}

export interface BootProgress {
  start_time: number;
  progress: number;
  logs: BootProgressLog[];
}

/**
 * Move type for createMove.
 * Truck loading and unloading start at a truck ground point and return there on success.
 * Loading requires the jack to be raised; unloading requires it to be lowered.
 */
export type MoveType =
  | 'standard'
  | 'charge' // Go to the charger and dock with it.
  | 'return_to_elevator_waiting_point'
  | 'enter_elevator'
  | 'leave_elevator' // Deprecated. Do not use.
  | 'along_given_route' // Deprecated. Use another type with `route_coordinates` instead.
  | 'align_with_rack' // Crawl under a rack (to jack it up later).
  | 'to_unload_point' // Move to a rack unload point (to jack it down later).
  | 'follow_target' // Follow a moving target.
  | 'load_onto_truck' // Load the carried rack onto a truck.
  | 'unload_from_truck'; // Unload a rack from a truck.

export type MoveState = 'idle' | 'moving' | 'succeeded' | 'failed' | 'cancelled';

/**
 * Payload for creating a move action.
 */
export interface MoveActionCreate {
  type?: MoveType;
  /** The initiator of the action (for diagnostic purposes only). */
  creator?: string;
  target_x?: number;
  target_y?: number;
  target_z?: number;
  target_ori?: number | null;
  /** In meters. */
  target_accuracy?: number | null;
  /**
   * A path to follow. Supported by most move types, e.g. `standard`, `charge`, `align_with_rack`.
   * A list of coordinates as a comma-separated string, in the format "x1, y1, x2, y2".
   */
  route_coordinates?: string;
  /**
   * The allowed detour distance when navigating around an obstacle while following a specified path.
   * Supported by most move types, e.g. `standard`, `charge`, `align_with_rack`.
   * When 0, the robot will stop and wait before an obstacle instead of going around it.
   */
  detour_tolerance?: number;
  /** If true, the action succeeds immediately when within the radius of `target_accuracy`. */
  use_target_zone?: boolean | null;
  /** Number of retries before the `charge` action fails. */
  charge_retry_count?: number;
  rack_area_id?: string;
  /** Optional properties. Available since 2.11.0. */
  properties?: {
    /** Strictly rotate without any linear velocity. Available since 2.11.0. */
    inplace_rotate?: boolean;
    /** Index into the layers of a rack stack. For `align_with_rack` and `to_unload_point`. */
    rack_layer?: number;
    /** Truck ground point in the format `<truck SN>/<point name>`. */
    target_id?: string;
  };
}

/**
 * Backward-compatible alias for move creation options.
 */
export type MoveOptions = MoveActionCreate;

export interface MoveAction extends MoveActionCreate {
  id: number;
  state: MoveState;
  is_charging: boolean | null;
  fail_reason: MoveFailReason;
  /** Internal failure message for debugging. */
  fail_reason_str: string;
  /** Internal failure message in Chinese for debugging. */
  fail_message: string;
  /** Unix timestamp in seconds. */
  create_time: number;
  /** Unix timestamp in seconds. */
  last_modified_time: number;
}

/**
 * Numeric reason codes for why a move action failed (`fail_reason` field).
 */
export enum MoveFailReason {
  None = 0,
  Unknown = 1,
  GetMapFailed = 2,
  StartingPointOutOfMap = 3,
  EndingPointOutOfMap = 4,
  StartingPointNotInGround = 5,
  EndingPointNotInGround = 6,
  StartingEqualEnding = 7,
  CalculateGlobalPathExtendedDataError = 8,
  /** Roads are not connected. */
  CalculationFailed = 9,
  CalculationTimeout = 10,
  NoGlobalPath = 11,
  NotGrabStartIndexOnGlobalPath = 12,
  NotGrabEndIndexOnGlobalPath = 13,
  PlanningTimeout = 14,
  MoveTimeout = 15,
  /** Local obstacle avoidance map data error / sensor data anomaly. */
  ControlCostmapError = 16,
  PowerCableConnected = 17,
  RotateTimeout = 18,
  ChargeRetryCountExceeded = 100,
  ChargeDockDetectionError = 101,
  /** Did not receive successful docking signal from charge dock. */
  ChargeDockSignalError = 102,
  InvalidChargeDock = 103,
  AlreadyCharging = 104,
  /** No charge current received for a long time after contact. */
  NoChargeCurrent = 105,
  InvalidCabinetPos = 200,
  CabinetDetectionError = 201,
  NoDockWithConveyer = 202,
  NoApproachConveyer = 203,
  ElevatorPointOccupied = 300,
  ElevatorClosed = 301,
  ElevatorPointObscuredTimeout = 302,
  ElevatorPointOccupancyDetectionTimeout = 303,
  ElevatorEnterProgressUpdateTimeout = 304,
  /** Number of input coordinates is not even, or number of track points < 2. */
  InvalidTrackPoints = 400,
  TooFarFromStartOfTrack = 401,
  InvalidRackDetectionPos = 500,
  RackDetectionError = 501,
  RackRetryCountExceeded = 502,
  UnloadPointOccupied = 503,
  UnloadPointUnreachable = 504,
  RackMoved = 505,
  JackInUpState = 506,
  InvalidRackAreaId = 507,
  /** Invalid rack area (no rack positions). */
  InvalidRackArea = 508,
  UnknownRackSpaceState = 509,
  NoRackInRackArea = 510,
  AlignFailedInRackArea = 511,
  NoFreeSpaceInRackArea = 512,
  FailedToUnloadInRackArea = 513,
  /** Follow target lost. */
  FollowFailed = 600,
  PoiDetectionError = 700,
  PoiUnreachable = 701,
  BarcodeDetectionError = 702,
  /** System exception. */
  PlatformAlertError = 1000,
  /** Service call error (REST API usage). */
  ServiceCallError = 1001,
  /** Internal ASSERT error. */
  InternalError = 1002,
  /** Map changed or cleared during task execution. */
  MapChanged = 1003,
  MoveActionTypeDeprecated = 1004,
}

/**
 * Custom error class that includes HTTP status code
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// ========== Bag Player Types ==========

/**
 * Prefix for the bag player API.
 */
export type BagPlayerPrefix = 'bags' | 'recording';

/**
 * Bag player metadata response.
 */
export interface BagPlayerMetadata {
  total_messages: number;
  start_time: number;
  end_time: number;
}

/**
 * Bag player chunk response with messages.
 */
export interface BagPlayerChunkResponse {
  total_messages: number;
  start_time: number;
  end_time: number;
  messages: BagPlayerMessage[];
}

/**
 * A single message from a bag file.
 */
export interface BagPlayerMessage {
  topic: string;
  __stamp: number;
  [key: string]: unknown;
}

export type MapItem = {
  id: number;
  uid: string;
  map_name: string;
  create_time: number;
  last_modified_time?: number;
  map_version: number;
  overlays_version: number;
  // File sizes in bytes (returned by list/detail endpoints)
  pbstream_size?: number;
  image_size?: number;
  // Grid info (returned from detail endpoint)
  grid_origin_x?: number;
  grid_origin_y?: number;
  grid_resolution?: number;
  // Overlays JSON string containing POI data
  overlays?: string;
};

type MapFileUpdateFields = Partial<
  Pick<
    MapItem,
    | 'map_name'
    | 'map_version'
    | 'overlays_version'
    | 'grid_origin_x'
    | 'grid_origin_y'
    | 'grid_resolution'
    | 'overlays'
  >
>;

export type MapFileUpdateRequest = MapFileUpdateFields &
  (
    | { carto_map_filename: string; occupancy_grid_filename?: string }
    | { carto_map_filename?: string; occupancy_grid_filename: string }
  );

/**
 * Dynamic traffic info: the no-passing zones overlaid on the current map.
 * Payload of the /get_traffic_info and /set_traffic_info ROS services.
 */
export interface TrafficInfo {
  /** Format version; only 1 is supported. */
  version: number;
  /** UID of the map this traffic info belongs to; must match the loaded map. */
  map_uid: string;
  /** Full-replacement list of no-passing zones; an empty array clears them all. */
  no_passing_zones: TrafficInfoZone[];
}

export interface TrafficInfoZone {
  /** Unique within the list. */
  id: string;
  /** Polygon vertices as [x, y] pairs, at least 3; closed by repeating the first point. */
  polygon: [number, number][];
  /** Reserved for future time-based activation; stored but always active in v1. */
  time_rules?: unknown[];
}

export type MappingTaskItem = {
  id: number;

  // timing / state
  start_time?: number;
  end_time?: number;
  state?: 'finished' | 'running' | 'cancelled';

  // mapping specific
  continue_mapping?: boolean;

  // File sizes in bytes (returned by list/detail endpoints)
  pbstream_size?: number;
  image_size?: number;
  bag_size?: number;

  // grid info
  grid_origin_x?: number;
  grid_origin_y?: number;
  grid_resolution?: number;
};

export type BagItem = {
  filename: string; // "8981307a02163yT_2025-11-17_07-50-00.bag"
  size: string; // "607.4KB"
  size_bytes: number; // 621988
  end: string; // "17-Nov-2025 08:00:00"
};

export type VideoFileItem = {
  filename: string;
  size: string;
  size_bytes: number;
  end: string;
};

export interface CoreDumpItem {
  filename: string;
  size: string;
  size_bytes: number;
  modify_time: string;
}

export interface CollectedDataItem {
  filename: string;
  size: string;
  size_bytes: number;
  modified_time: string;
}

/**
 * Request to create a recording (save a bag).
 */
export interface CreateRecordingRequest {
  /** Suffix appended to the filename: {time}_{filename_suffix}.bag */
  filename_suffix?: string;
  /** Duration string e.g. "2m", "5m". Maximum 5m. */
  duration?: string;
  /** Category. Currently only "pos" is supported. */
  category?: string;
}

/**
 * Response from creating a recording.
 */
export interface CreateRecordingResponse {
  filename: string;
  size: string;
  size_bytes: number;
  end: string;
  download_url: string;
}

/**
 * Response from querying a pose (charger, pallet, trailer, rack).
 */
export interface QueryPoseResponse {
  pose: {
    pos: [number, number];
    ori: number;
  };
  /** Reference point for the returned pose. */
  ref?: 'center_of_front_edge' | 'center_of_rear_edge';
}

export type PoseQueryType = 'charger_pose' | 'pallet_pose' | 'trailer_pose' | 'rack_pose';

// ========== Diagnostic Log Types ==========

/**
 * Diagnostic log source served by the robot API.
 * - `kernel_logs`: /var/log/kern.log and its rotated files.
 * - `robot_logs`: /var/log/syslog and its rotated files, filtered to the
 *   `start_all` program.
 */
export type DiagnosticLogSource = 'kernel_logs' | 'robot_logs';

/**
 * Query parameters for a diagnostic log search.
 */
export interface DiagnosticLogQueryOptions {
  /**
   * Required literal ASCII case-insensitive substrings matched against the
   * message body. Multiple keywords are ORed.
   */
  keywords: string[];
  /** Maximum matching records before grouping. Default 100, range 1-500. */
  limit?: number;
  /** Inclusive Unix timestamp in seconds. */
  startTime?: number;
  /** Exclusive Unix timestamp in seconds. */
  endTime?: number;
}

/**
 * Consecutive log records that share a timestamp.
 */
export interface DiagnosticLogEntry {
  /** Unix timestamp in seconds. */
  timestamp: number;
  /** Messages in write order, including the log level prefix. */
  messages: string[];
}

/**
 * Response from a diagnostic log query.
 */
export interface DiagnosticLogQueryResponse {
  /** Log file queried: `kern.log` or `syslog`. */
  source: string;
  /** True when the number of matching records exceeded `limit`. */
  truncated: boolean;
  entries: DiagnosticLogEntry[];
}

/**
 * Progress reported while a diagnostic log source is still being indexed.
 */
export interface DiagnosticLogWarmupInfo {
  error: string;
  retry_after_sec: number;
  indexed_files: number;
  total_files: number;
}

/**
 * Thrown with status 503 while a diagnostic log index is still warming up.
 * `retryAfterSec` states how long to wait before another attempt.
 */
export class DiagnosticLogWarmingUpError extends ApiError {
  constructor(
    message: string,
    public retryAfterSec: number,
    public indexedFiles: number,
    public totalFiles: number,
  ) {
    super(message, 503);
    this.name = 'DiagnosticLogWarmingUpError';
  }
}
