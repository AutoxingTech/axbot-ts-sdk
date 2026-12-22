// Copyright (c) 2026 Autoxing Technology
// SPDX-License-Identifier: MIT

import { CollectedDataFile } from './topicMessages';
import { FeatureCollection } from './geojson';
import { ax_proto_msgs } from './proto/generated.js';
import {
  CollectedDataItem,
  MapItem,
  MapFileUpdateRequest,
  StartMappingRequest,
  StopMappingRequest,
  DeviceInfo,
  BriefDeviceInfo,
  WifiNetwork,
  SensorsList,
  UsbDevice,
  MappingTaskItem,
  BootProgress,
  MoveActionCreate,
  MoveAction,
  ApiError,
  BagPlayerPrefix,
  BagPlayerMetadata,
  BagPlayerChunkResponse,
  BagItem,
  CoreDumpItem,
  VideoFileItem,
  CreateRecordingRequest,
  CreateRecordingResponse,
  QueryPoseResponse,
  PoseQueryType,
  TrafficInfo,
  DiagnosticLogSource,
  DiagnosticLogQueryOptions,
  DiagnosticLogQueryResponse,
  DiagnosticLogWarmupInfo,
  DiagnosticLogWarmingUpError,
} from './robotApiType';

export * from './robotApiType';

/**
 * Virtual interface for publishing notifications.
 * The host application injects a concrete implementation.
 */
export interface NotificationSink {
  showNotification(notification: {
    title?: string;
    message: string;
    type?: 'warning' | 'danger' | 'success';
    dismissible?: boolean;
  }): void;
}

/**
 * Configuration for RobotApi. Injected by the host application.
 */
export interface RobotApiConfig {
  /** Returns the base URL prefix for all API calls, e.g. "/robot_api/v1/{SN}" */
  getApiBase(): string;
  /** Notification sink for error display. If not provided, errors are only logged to console. */
  notification?: NotificationSink;
  /** Hook for latest API activity display */
  onApiCalled?: (info: { method: string; url: string; payload?: any; status?: number }) => void;
  /** If true, API errors will throw exceptions
   * instead of handling them via the notification sink to fail silently */
  throwOnError?: boolean;
}

export interface SubmapQueryV2FetchResult {
  message: ax_proto_msgs.slam.SubmapQueryV2Response;
  payloadLength: number;
}

export interface GetMapImageFetchResult {
  message: ax_proto_msgs.slam.GetMapImageResponse;
  payloadLength: number;
}

/** A planar pose in the map frame: metres and radians. */
export interface RoutePlanPose {
  x: number;
  y: number;
  theta: number;
}

/** One restored point of a planned route. */
export interface RoutePlanPoint {
  x: number;
  y: number;
  theta: number;
  /** Motion mode from this point to the next one; `NONE` on the last point. */
  motionMode: ax_proto_msgs.MotionMode.Type;
  /** True when the robot rotates in place at this point. */
  spin: boolean;
}

export interface RoutePlanFetchResult {
  message: ax_proto_msgs.RoutePlanResponse;
  /** Route points restored from the delta-encoded payload; empty on failure. */
  points: RoutePlanPoint[];
  payloadLength: number;
}

/**
 * Restore the absolute route points of a `RoutePlanResponse`.
 *
 * The response stores positions as per-point deltas of quantized coordinates and
 * orientations as absolute quantized angles, so the points have to be summed in
 * order (see `route_server.proto`).
 */
export function decodeRoutePlanPoints(
  response: ax_proto_msgs.IRoutePlanResponse,
): RoutePlanPoint[] {
  const origin = response.origin ?? {};
  const positionResolution = response.position_resolution ?? 0;
  const angleResolution = response.angle_resolution ?? 0;
  const dx = response.dx ?? [];
  const dy = response.dy ?? [];
  const theta = response.theta ?? [];
  const motionMode = response.motion_mode ?? [];
  const spinIndex = new Set(response.spin_index ?? []);

  const points: RoutePlanPoint[] = [];
  let quantizedX = 0;
  let quantizedY = 0;
  for (let i = 0; i < dx.length; i++) {
    quantizedX += dx[i];
    quantizedY += dy[i];
    points.push({
      x: (origin.x ?? 0) + quantizedX * positionResolution,
      y: (origin.y ?? 0) + quantizedY * positionResolution,
      theta: (theta[i] ?? 0) * angleResolution,
      motionMode: motionMode[i] ?? ax_proto_msgs.MotionMode.Type.NONE,
      spin: spinIndex.has(i),
    });
  }
  return points;
}

/**
 * Desired response content type for REST API calls.
 * - `'json'`: application/json (default)
 * - `'protobuf'`: application/x-protobuf
 * - `'text'`: text/plain
 * - `'html'`: text/html
 * - `'none'`: no Accept header (let the server decide)
 */
export type AcceptType = 'json' | 'protobuf' | 'text' | 'html' | 'none';

/**
 * Client wrapper for the Robot REST API.
 * Provides typed methods for interacting with the robot's various endpoints
 * (e.g., chassis, mappings, device info, settings) and handles error formatting.
 * Must be initialized with `init(config)` before use.
 */
export class RobotApi {
  private config: RobotApiConfig | undefined;

  /**
   * Initialize the RobotApi with configuration.
   * Must be called before making any API calls.
   */
  init(config: RobotApiConfig): void {
    this.config = config;
  }

  private getConfig(): RobotApiConfig {
    if (!this.config) {
      throw new Error('RobotApi not initialized. Call init() first.');
    }
    return this.config;
  }

  // Keep user-facing transport errors short enough for compact UI surfaces.
  private truncateErrorText(text: string): string {
    return text.length > 200 ? text.slice(0, 200) : text;
  }

  // Normalize small wording differences so duplicate HTTP status messages collapse cleanly.
  private normalizeErrorText(text: string): string {
    return text
      .toLowerCase()
      .replace(/^\d+\s+/, '')
      .replace(/\btemporarily\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private looksLikeHtml(text: string): boolean {
    return /<\s*html[\s>]|<\s*body[\s>]|<\s*head[\s>]|<\s*title[\s>]|<\s*h1[\s>]|<!doctype\s+html/i.test(
      text,
    );
  }

  // Strip simple HTML error pages down to readable text before surfacing them in the UI.
  private extractHtmlText(text: string): string | null {
    const stripped = text
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim();

    return stripped || null;
  }

  // Prefer structured API errors, but fall back to sanitized plain text for proxy/server error pages.
  private async formatErrorDetail(res: Response): Promise<string> {
    const statusDetail = `${res.status} ${res.statusText}`;

    try {
      const text = (await res.text()).trim();
      if (!text) {
        return statusDetail;
      }

      try {
        const json = JSON.parse(text);
        if (json.detail) {
          return this.truncateErrorText(
            typeof json.detail === 'string' ? json.detail : JSON.stringify(json.detail),
          );
        }
        if (json.message) {
          return this.truncateErrorText(json.message);
        }
        return this.truncateErrorText(text);
      } catch {
        const contentType = res.headers.get('content-type')?.toLowerCase() || '';
        if (contentType.includes('text/html') || this.looksLikeHtml(text)) {
          const htmlText = this.extractHtmlText(text);
          if (!htmlText) {
            return statusDetail;
          }

          if (
            htmlText.startsWith(`${res.status} `) ||
            this.normalizeErrorText(htmlText) === this.normalizeErrorText(statusDetail)
          ) {
            return this.truncateErrorText(htmlText);
          }

          return htmlText.toLowerCase() === statusDetail.toLowerCase()
            ? statusDetail
            : this.truncateErrorText(`${statusDetail}\n${htmlText}`);
        }

        return this.truncateErrorText(text);
      }
    } catch {
      return statusDetail;
    }
  }

  private acceptHeader(accept: AcceptType): string | undefined {
    switch (accept) {
      case 'json':
        return 'application/json';
      case 'protobuf':
        return 'application/x-protobuf';
      case 'text':
        return 'text/plain';
      case 'html':
        return 'text/html';
      case 'none':
        return undefined;
    }
  }

  private async doRequest(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'GET',
    url: string,
    data: any,
    signal?: AbortSignal,
    opts?: { accept?: AcceptType; headers?: Record<string, string> },
  ): Promise<Response> {
    const base = this.getConfig().getApiBase();
    const fullUrl = `${base}/${url}`;
    const cb = this.getConfig().onApiCalled;
    if (cb) cb({ method, url: fullUrl, payload: data });
    const accept = this.acceptHeader(opts?.accept ?? 'json');
    let res: Response;
    if (method === 'GET' || method === 'DELETE') {
      res = await fetch(fullUrl, {
        method,
        headers: { ...(accept ? { Accept: accept } : {}), ...opts?.headers },
        credentials: 'include',
        signal,
      });
    } else {
      res = await fetch(fullUrl, {
        method,
        headers: {
          ...(accept ? { Accept: accept } : {}),
          'Content-Type': 'application/json',
          ...opts?.headers,
        },
        credentials: 'include',
        body: JSON.stringify(data),
        signal,
      });
    }
    if (cb) cb({ method, url: fullUrl, payload: data, status: res.status });
    return res;
  }

  protected async patchImpl(
    url: string,
    data: any,
    signal?: AbortSignal,
    opts?: { headers?: Record<string, string> },
  ): Promise<Response> {
    return this.doRequest('PATCH', url, data, signal, opts);
  }

  protected async putImpl(url: string, data: any, signal?: AbortSignal): Promise<Response> {
    return this.doRequest('PUT', url, data, signal);
  }

  protected async postImpl(url: string, data: any, signal?: AbortSignal): Promise<Response> {
    return this.doRequest('POST', url, data, signal);
  }
  protected async postFormDataImpl(
    url: string,
    formData: FormData,
    signal?: AbortSignal,
  ): Promise<Response> {
    const base = this.getConfig().getApiBase();
    const fullUrl = `${base}/${url}`;
    const cb = this.getConfig().onApiCalled;
    if (cb) cb({ method: 'POST', url: fullUrl, payload: formData });
    const res = await fetch(fullUrl, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      credentials: 'include',
      body: formData,
      signal,
    });
    if (cb) cb({ method: 'POST', url: fullUrl, payload: formData, status: res.status });
    return res;
  }
  protected async deleteImpl(url: string, signal?: AbortSignal): Promise<Response> {
    return this.doRequest('DELETE', url, null, signal);
  }

  protected async getImpl(
    url: string,
    signal?: AbortSignal,
    opts?: { accept?: AcceptType },
  ): Promise<Response> {
    return this.doRequest('GET', url, null, signal, opts);
  }

  /**
   * Extract error message from a Response object.
   */
  private async extractErrorMessage(res: Response): Promise<string> {
    return this.formatErrorDetail(res);
  }

  /**
   * Perform a PATCH request. Throws an Error if the response is not ok.
   */
  async patch(url: string, data: any, signal?: AbortSignal): Promise<Response> {
    const res = await this.patchImpl(url, data, signal);
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new Error(detail);
    }
    return res;
  }

  /**
   * Perform a PUT request. Throws an Error if the response is not ok.
   */
  async put(url: string, data: any, signal?: AbortSignal): Promise<Response> {
    const res = await this.putImpl(url, data, signal);
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new Error(detail);
    }
    return res;
  }

  /**
   * Perform a POST request. Throws an Error if the response is not ok.
   */
  async post(url: string, data: any, signal?: AbortSignal): Promise<Response> {
    const res = await this.postImpl(url, data, signal);
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new Error(detail);
    }
    return res;
  }

  /**
   * Perform a DELETE request. Throws an Error if the response is not ok.
   */
  async delete(url: string, signal?: AbortSignal): Promise<Response> {
    const res = await this.deleteImpl(url, signal);
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new Error(detail);
    }
    return res;
  }

  /**
   * Perform a GET request. Returns the raw Response without throwing on errors.
   */
  async getResponse(url: string, signal?: AbortSignal): Promise<Response> {
    return this.getImpl(url, signal);
  }

  /**
   * Perform a GET request. Throws an Error if the response is not ok.
   */
  async get(url: string, signal?: AbortSignal, opts?: { accept?: AcceptType }): Promise<Response> {
    const res = await this.getImpl(url, signal, opts);
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new ApiError(detail, res.status);
    }
    return res;
  }

  async showError(title: string, message: string, res: Response | any) {
    if (res instanceof Error && res.name === 'AbortError') {
      return;
    }
    if (res instanceof DOMException && res.name === 'AbortError') {
      return;
    }

    if (res instanceof Response) {
      const detail = await this.formatErrorDetail(res);
      message = message + detail;
    } else if (res?.message) {
      message = message + res.message;
    } else if (res) {
      message = message + String(res);
    }

    console.error(message);
    this.config?.notification?.showNotification({
      title,
      message: message,
      type: 'danger',
      dismissible: true,
    });
  }

  /**
   * Set the robot pose on the server. x,y in meters and theta in radians.
   * @param opts.adjust_position - If true, attempt to correct initial position errors within a small area.
   *   If false, no correction will be attempted. If not provided, behavior is version-dependent.
   */
  async setPose(
    x: number,
    y: number,
    theta: number,
    opts?: { adjust_position?: boolean },
  ): Promise<boolean> {
    const requestData = { position: [x, y], ori: theta, ...opts };
    return this.apiCall(() => this.postImpl('chassis/pose', requestData), 'Set Pose', false);
  }

  /**
   * Change the current map on the robot and reset pose to a safe default.
   * Mirrors the `robot.changeMap` builtin command behavior.
   */
  async setMap(mapId?: number): Promise<boolean> {
    if (mapId === undefined || mapId === null) {
      if (this.config?.throwOnError) {
        throw new Error('Map ID is required');
      }
      await this.showError('Set Map Failed', 'Map ID is required: ', '');
      return false;
    }

    const failTitle = `Failed to change map to ${mapId}`;

    try {
      const res1 = await this.postImpl('chassis/current-map', { map_id: mapId });
      if (!res1.ok) {
        if (this.config?.throwOnError) {
          const detail = await this.extractErrorMessage(res1);
          throw new ApiError(detail, res1.status);
        }
        await this.showError(failTitle, '', res1);
        return false;
      }

      const res2 = await this.postImpl('chassis/pose', { position: [0, 0], ori: 1.57 });
      if (!res2.ok) {
        if (this.config?.throwOnError) {
          const detail = await this.extractErrorMessage(res2);
          throw new ApiError(detail, res2.status);
        }
        await this.showError('Failed to set default pose', '', res2);
        return false;
      }

      return true;
    } catch (e: any) {
      if (this.config?.throwOnError) {
        throw e;
      }
      await this.showError(failTitle, '', e);
      return false;
    }
  }

  /**
   * Set the current map by providing map data directly.
   * Available since version 2.7.0.
   *
   * @deprecated This method is extremely slow and memory-intensive for large maps.
   * Prefer {@link setMapFromFile} (available since v2.11.0) instead.
   */
  async setMapWithData(params: {
    map_name: string;
    occupancy_grid: string; // Base64-encoded PNG image
    carto_map: string; // Binary map data
    grid_resolution: number;
    grid_origin_x: number;
    grid_origin_y: number;
    overlays: string;
  }): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('chassis/current-map', params),
      'Set Current Map With Data',
      false,
    );
  }

  /**
   * Set the current map by loading local files on the robot.
   * Available since version 2.11.0.
   * Requires .pbstream, .png, and .yaml files sharing the same base path and name.
   * @param pbstreamPath - absolute path to the .pbstream file, e.g. "/home/simba/tmp_map/map_73.pbstream"
   * @param mapName - name to assign to the map
   */
  async setMapFromFile(pbstreamPath: string, mapName: string): Promise<boolean> {
    return this.apiCall(
      () =>
        this.postImpl('chassis/current-map', {
          data_url: `file://${pbstreamPath}`,
          map_name: mapName,
        }),
      'Set Current Map From File',
      false,
    );
  }

  async cancelCurrentMove(): Promise<boolean> {
    return this.apiCall(
      () => this.patchImpl('chassis/moves/current', { state: 'cancelled' }),
      'Cancel Move',
      false,
    );
  }

  async createMove(opts: MoveActionCreate): Promise<boolean> {
    const body = { ...opts, type: opts.type ?? 'standard' };
    return this.apiCall(() => this.postImpl('chassis/moves', body), 'Create Move', false);
  }

  protected async apiCall<T>(
    operation: () => Promise<Response>,
    errorTitle: string,
    defaultValue: T,
  ): Promise<T> {
    try {
      const res = await operation();
      if (!res.ok) {
        if (this.config?.throwOnError) {
          const detail = await this.extractErrorMessage(res);
          throw new ApiError(detail, res.status);
        }
        await this.showError(`${errorTitle} Failed`, '', res);
        return defaultValue;
      }
      // If defaultValue is boolean true, return it directly; otherwise parse JSON
      return typeof defaultValue === 'boolean' && defaultValue === false
        ? (true as T)
        : await res.json();
    } catch (e: any) {
      if (this.config?.throwOnError) {
        throw e;
      }
      await this.showError(`${errorTitle} Error`, '', e);
      return defaultValue;
    }
  }

  async getMoves(): Promise<MoveAction[]> {
    return this.apiCall(() => this.getImpl('chassis/moves'), 'Get Moves', []);
  }

  async getMoveById(id: number): Promise<MoveAction | null> {
    return this.apiCall(() => this.getImpl(`chassis/moves/${id}`), 'Get Move', null);
  }

  async saveBag(req: CreateRecordingRequest = {}): Promise<CreateRecordingResponse | null> {
    return this.apiCall(() => this.postImpl('recording/', req), 'Save Bag', null);
  }

  async startMapping(req: StartMappingRequest = {}): Promise<boolean> {
    const payload = {
      continue_mapping: req.continue_mapping ?? false,
      start_pose_type: req.start_pose_type ?? 'zero',
    };
    return this.apiCall(() => this.postImpl('mappings/', payload), 'Start Mapping', false);
  }

  async stopMapping(req: Omit<StopMappingRequest, 'state'> = {}): Promise<boolean> {
    const payload: StopMappingRequest = {
      state: 'finished',
      new_map_only: req.new_map_only ?? false,
    };
    return this.apiCall(() => this.patchImpl('mappings/current', payload), 'Stop Mapping', false);
  }

  async abortMapping(): Promise<boolean> {
    const payload: StopMappingRequest = { state: 'cancelled' };
    return this.apiCall(() => this.patchImpl('mappings/current', payload), 'Abort Mapping', false);
  }

  async saveMappingAsMap(mappingId: number, mapName: string): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('maps/', { mapping_id: mappingId, map_name: mapName }),
      'Save Mapping As Map',
      false,
    );
  }

  async getMappingTasks(): Promise<MappingTaskItem[]> {
    return this.apiCall(() => this.getImpl('mappings/'), 'Get Mapping Tasks', []);
  }

  async getMappingTask(mappingId: number): Promise<MappingTaskItem | null> {
    return this.apiCall(() => this.getImpl(`mappings/${mappingId}`), 'Get Mapping Task', null);
  }

  async deleteMappingTask(mappingId: number): Promise<boolean> {
    return this.apiCall(
      () => this.deleteImpl(`mappings/${mappingId}`),
      'Delete Mapping Task',
      false,
    );
  }

  async deleteAllMappingTasks(): Promise<boolean> {
    return this.apiCall(() => this.deleteImpl(`mappings/`), 'Delete All Mapping Tasks', false);
  }

  async deleteMap(mapId: number): Promise<boolean> {
    return this.apiCall(() => this.deleteImpl(`maps/${mapId}`), 'Delete Map', false);
  }

  async getMaps(): Promise<MapItem[]> {
    return this.apiCall(() => this.getImpl('maps/'), 'Get Maps', []);
  }

  async getMap(id: number): Promise<MapItem | null> {
    return this.apiCall(() => this.getImpl(`maps/${id}`), 'Get Map', null);
  }

  async updateMap(id: number, patch: Partial<MapItem>): Promise<boolean> {
    return this.apiCall(() => this.patchImpl(`maps/${id}`, patch), 'Update Map', false);
  }

  async updateMapWithFile(id: number, request: MapFileUpdateRequest): Promise<boolean> {
    return this.apiCall(
      async () => {
        const deviceInfoResponse = await this.getImpl('device/info');
        if (!deviceInfoResponse.ok) {
          return deviceInfoResponse;
        }

        const deviceInfo = (await deviceInfoResponse.json()) as DeviceInfo;
        if (deviceInfo.caps?.mapUpdateWithFile !== true) {
          throw new Error('Robot does not support mapUpdateWithFile');
        }

        return this.postImpl(`maps/${id}`, request);
      },
      'Update Map From File',
      false,
    );
  }

  async uploadMap(formData: FormData): Promise<MapItem | null> {
    return this.apiCall(() => this.postFormDataImpl('maps/', formData), 'Upload Map', null);
  }

  async setControlMode(mode: string): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/wheel_control/set_control_mode', { control_mode: mode }),
      'Set Control Mode',
      false,
    );
  }

  async setEmergencyStop(enable: boolean): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/wheel_control/set_emergency_stop', { enable }),
      enable ? 'Emergency Stop' : 'Resume',
      false,
    );
  }

  async wakeDevice(): Promise<boolean> {
    return this.apiCall(() => this.postImpl('services/wake_up_device', {}), 'Wake', false);
  }

  async jackUp(): Promise<boolean> {
    return this.apiCall(() => this.postImpl('services/jack_up', {}), 'Jack Up', false);
  }

  async jackDown(): Promise<boolean> {
    return this.apiCall(() => this.postImpl('services/jack_down', {}), 'Jack Down', false);
  }

  async clearJackErrors(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/clear_jack_errors', {}),
      'Clear Jack Errors',
      false,
    );
  }

  async towingHookLock(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/towing_hook_lock', {}),
      'Towing Hook Lock',
      false,
    );
  }

  async towingHookRelease(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/towing_hook_release', {}),
      'Towing Hook Release',
      false,
    );
  }

  async clearTowingHookError(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/clear_towing_hook_error', {}),
      'Clear Towing Hook Error',
      false,
    );
  }

  async loadCargo(): Promise<boolean> {
    return this.apiCall(() => this.postImpl('services/load_cargo', {}), 'Load Cargo', false);
  }

  async unloadCargo(): Promise<boolean> {
    return this.apiCall(() => this.postImpl('services/unload_cargo', {}), 'Unload Cargo', false);
  }

  async startCollectingLandmarks(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/start_collecting_landmarks', {}),
      'Start Collecting Landmarks',
      false,
    );
  }

  async stopCollectingLandmarks(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/stop_collecting_landmarks', {}),
      'Stop Collecting Landmarks',
      false,
    );
  }

  async getDeviceInfo(): Promise<DeviceInfo | null> {
    return this.apiCall(() => this.getImpl('device/info'), 'Get Device Info', null);
  }

  async getBriefDeviceInfo(): Promise<BriefDeviceInfo | null> {
    return this.apiCall(() => this.getImpl('device/info/brief'), 'Get Brief Device Info', null);
  }

  async getAvailableWifis(): Promise<WifiNetwork[]> {
    return this.apiCall(() => this.getImpl('device/available_wifis'), 'Get Available Wifis', []);
  }

  async getUsbDevices(): Promise<UsbDevice[]> {
    return this.apiCall(() => this.getImpl('device/usb_devices'), 'Get USB Devices', []);
  }

  async getSavedUsbDevices(): Promise<UsbDevice[]> {
    return this.apiCall(
      () => this.getImpl('device/usb_devices/saved'),
      'Get Saved USB Devices',
      [],
    );
  }

  async saveUsbDevices(devices: UsbDevice[]): Promise<boolean> {
    return this.apiCall(
      () => this.putImpl('device/usb_devices/saved', devices),
      'Save USB Devices',
      false,
    );
  }

  async clearSavedUsbDevices(): Promise<boolean> {
    return this.apiCall(
      () => this.deleteImpl('device/usb_devices/saved'),
      'Clear Saved USB Devices',
      false,
    );
  }

  async getChronyConfig(): Promise<string> {
    const res = await this.get('device/chrony/chrony.conf');
    return res.text();
  }

  async getChronySources(): Promise<string[]> {
    return this.apiCall(() => this.getImpl('device/chrony/sources'), 'Get Chrony Sources', []);
  }

  async setChronySources(sources: string[]): Promise<boolean> {
    return this.apiCall(
      () => this.putImpl('device/chrony/sources', sources),
      'Set Chrony Sources',
      false,
    );
  }

  async restoreChronySources(): Promise<boolean> {
    return this.apiCall(
      () => this.deleteImpl('device/chrony/sources'),
      'Restore Chrony Sources',
      false,
    );
  }

  async getChronyAllows(): Promise<string[]> {
    return this.apiCall(() => this.getImpl('device/chrony/allows'), 'Get Chrony Allows', []);
  }

  async setChronyAllows(allows: string[]): Promise<boolean> {
    return this.apiCall(
      () => this.putImpl('device/chrony/allows', allows),
      'Set Chrony Allows',
      false,
    );
  }

  async disableNtpServer(): Promise<boolean> {
    return this.apiCall(() => this.deleteImpl('device/chrony/allows'), 'Disable NTP Server', false);
  }

  async getSensors(): Promise<SensorsList> {
    return this.apiCall(() => this.getImpl('device/sensors'), 'Get Sensors', {} as SensorsList);
  }

  async getBootProgress(): Promise<BootProgress | null> {
    try {
      const res = await this.getResponse('device/boot_progress');
      if (!res.ok) {
        if (this.config?.throwOnError) {
          const detail = await this.extractErrorMessage(res);
          throw new ApiError(detail, res.status);
        }
        return null;
      }
      const contentType = res.headers.get('Content-Type') || '';
      if (!contentType.includes('application/json')) return null;
      return (await res.json()) as BootProgress;
    } catch (e: any) {
      if (this.config?.throwOnError) {
        throw e;
      }
      return null;
    }
  }

  async getWifiInfo(): Promise<any> {
    return this.apiCall(() => this.getImpl('device/wifi_info'), 'Get Wifi Info', null);
  }

  async getCollectedData(): Promise<CollectedDataItem[]> {
    return this.apiCall(() => this.getImpl('collected_data/'), 'Get Collected Data', []);
  }

  async getCollectedDataFile(filename: string): Promise<CollectedDataFile | null> {
    return this.apiCall(
      () => this.getImpl(`collected_data/${filename}`),
      'Get Collected Data File',
      null,
    );
  }

  async removeCollectedData(filename?: string): Promise<boolean> {
    const endpoint = filename ? `collected_data/${filename}` : 'collected_data/';
    return this.apiCall(() => this.deleteImpl(endpoint), 'Delete Collected Data', false);
  }

  /**
   * Query a pose of interest based on the robot's current position.
   * @param type - Which pose to query: charger, pallet, trailer, or rack.
   * @param ref - For rack_pose: which edge to use as reference. Defaults to center_of_front_edge.
   */
  async queryPose(
    type: PoseQueryType,
    ref?: 'center_of_front_edge' | 'center_of_rear_edge',
  ): Promise<QueryPoseResponse | null> {
    const url = ref ? `services/query_pose/${type}?ref=${ref}` : `services/query_pose/${type}`;
    return this.apiCall(() => this.getImpl(url), 'Query Pose', null);
  }

  async calibrateImuBias(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/imu/recalibrate', {}),
      'IMU Bias Calibration',
      false,
    );
  }

  async probeV2xBeacons(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/probe_v2x_beacons', {}),
      'Probe V2X Beacons',
      false,
    );
  }

  async calibrateGyroScale(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/imu/calibrate_gyro_scale', {}),
      'Gyroscope Calibration',
      false,
    );
  }

  async calibrateDepthCameras(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/calibrate_depth_cameras', {}),
      'Depth Camera Calibration',
      false,
    );
  }

  async calibrateDepthCameraMasks(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/calibrate_depth_camera_masks', {}),
      'Depth Camera Mask Calibration',
      false,
    );
  }

  async calibrateLidarYaws(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/calibrate_lidar_yaws', {}),
      'Lidar Yaw Calibration',
      false,
    );
  }

  async calibrateDuoLidarPoses(
    calibration_step?: 'single_shot' | 'right_wall' | 'front_wall',
  ): Promise<boolean> {
    const body = calibration_step ? { calibration_step } : {};
    return this.apiCall(
      () => this.postImpl('services/calibrate_duo_lidar_poses', body),
      'Duo Lidar Poses Calibration',
      false,
    );
  }

  async calibrateForkliftBackwardCameras(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/calibrate_forklift_backward_camera', {}),
      'Forklift Backward Depth Camera Calibration',
      false,
    );
  }

  async calibrateForkliftLidarPoses(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/calibrate_forklift_lidar_poses', {}),
      'Forklift Lidar Calibration',
      false,
    );
  }

  /**
   * Level the forklift head 3D lidar on the ground and align it with the main lidar.
   * POST /services/calibrate_forklift_head_lidar
   */
  async calibrateForkliftHeadLidar(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/calibrate_forklift_head_lidar', {}),
      'Forklift Head Lidar Calibration',
      false,
    );
  }

  async calibrateHeadLidar(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/calibrate_head_lidar_pose', {}),
      'Head Lidar Calibration',
      false,
    );
  }

  async calibrateRearLidar(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/calibrate_rear_lidar_pose', {}),
      'Rear Lidar Calibration',
      false,
    );
  }

  async calibrateTopLidar(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/calibrate_top_lidar_pose', {}),
      'Top Lidar Calibration',
      false,
    );
  }

  /**
   * Take the current mast height as the new 0 m tick base.
   * POST /ros/jack_mast/calibrate_mast_tick_base — proxies to the /calibrate_mast_tick_base ROS service.
   */
  async calibrateMastTickBase(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('ros/jack_mast/calibrate_mast_tick_base', {}),
      'Mast Tick Base Calibration',
      false,
    );
  }

  /**
   * List all bag files.
   */
  async getBags(): Promise<BagItem[]> {
    return this.apiCall(() => this.getImpl('bags/'), 'Get Bags', []);
  }

  /**
   * List all alert-triggered recordings.
   */
  async getRecordings(): Promise<BagItem[]> {
    return this.apiCall(() => this.getImpl('recording/'), 'Get Recordings', []);
  }

  /**
   * List all core dump files.
   */
  async getCoreDumps(): Promise<CoreDumpItem[]> {
    return this.apiCall(() => this.getImpl('core_dumps/'), 'Get Core Dumps', []);
  }

  /**
   * List all video files.
   */
  async getVideos(): Promise<VideoFileItem[]> {
    return this.apiCall(() => this.getImpl('videos/'), 'Get Videos', []);
  }

  /**
   * Delete a specific bag file or all bags.
   * @param filename - The bag filename to delete. If empty, deletes all bags.
   */
  async removeBag(filename?: string): Promise<boolean> {
    const endpoint = filename ? `bags/${filename}` : 'bags/';
    return this.apiCall(() => this.deleteImpl(endpoint), 'Delete Bag', false);
  }

  /**
   * Delete a specific recording (alert-triggered bag) or all recordings.
   * @param filename - The recording filename to delete. If empty, deletes all recordings.
   */
  async removeRecording(filename?: string): Promise<boolean> {
    const endpoint = filename ? `recording/${filename}` : 'recording/';
    return this.apiCall(() => this.deleteImpl(endpoint), 'Delete Recording', false);
  }

  /**
   * Delete a specific core dump or all core dumps.
   * @param filename - The core dump filename to delete. If empty, deletes all core dumps.
   */
  async removeCoreDump(filename?: string): Promise<boolean> {
    const endpoint = filename ? `core_dumps/${filename}` : 'core_dumps/';
    return this.apiCall(() => this.deleteImpl(endpoint), 'Delete Core Dump', false);
  }

  /**
   * Delete a specific video file or all videos.
   * @param filename - The video filename to delete. If empty, deletes all videos.
   */
  async removeVideo(filename?: string): Promise<boolean> {
    const endpoint = filename ? `videos/${filename}` : 'videos/';
    return this.apiCall(() => this.deleteImpl(endpoint), 'Delete Video', false);
  }

  /**
   * Shutdown or reboot the device.
   * @param target - 'main_computing_unit' for main board only, 'main_power_supply' for whole device
   * @param reboot - true to reboot, false to shutdown
   */
  async shutdownDevice(
    target: 'main_computing_unit' | 'main_power_supply',
    reboot: boolean,
  ): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/baseboard/shutdown', { target, reboot }),
      'Shutdown/Reboot',
      false,
    );
  }

  /**
   * Restart the main robot service.
   */
  async restartAxbot(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/restart_service', {}),
      'Restart axbot',
      false,
    );
  }

  /**
   * Restart the py_axbot service.
   */
  async restartPyAxbot(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/restart_py_axbot', {}),
      'Restart py_axbot',
      false,
    );
  }

  /**
   * Start global positioning to find the pose of the robot globally with current sensor data.
   */
  async startGlobalPositioning(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/start_global_positioning', {}),
      'Global Positioning',
      false,
    );
  }

  /**
   * Clear wheel errors.
   */
  async clearWheelErrors(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/wheel_control/clear_errors', {}),
      'Clear Wheel Errors',
      false,
    );
  }

  /**
   * Clear shutdown error.
   */
  async clearShutdownError(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/clear_system_down_unexpectedly', {}),
      'Clear Shutdown Error',
      false,
    );
  }

  /**
   * Clear slipping error.
   */
  async clearSlippingError(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/clear_slipping_error', {}),
      'Clear Slipping Error',
      false,
    );
  }

  /**
   * Clear steering angle error.
   */
  async clearSteeringAngleError(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/clear_steering_angle_error', {}),
      'Clear Steering Angle Error',
      false,
    );
  }

  /**
   * Clear flip (tilt) error.
   */
  async clearFlipError(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/monitor/clear_flip_error', {}),
      'Clear Flip Error',
      false,
    );
  }

  /**
   * Soft reset wheels.
   */
  async resetWheels(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('services/wheel_control/reset_wheels', {}),
      'Reset Wheels',
      false,
    );
  }

  /**
   * Confirm emergency stop on slope.
   */
  async confirmEstop(): Promise<boolean> {
    return this.apiCall(() => this.postImpl('services/confirm_estop', {}), 'Confirm E-Stop', false);
  }

  /**
   * Get the settings schema from the robot.
   */
  async getSettingsSchema(): Promise<Response> {
    return this.getImpl('system/settings/schema');
  }

  /**
   * Get the effective (currently active) settings from the robot.
   */
  async getEffectiveSettings(): Promise<Response> {
    return this.getImpl('system/settings/effective');
  }

  /**
   * Patch user settings on the robot.
   */
  async patchUserSettings(changes: Record<string, any>, etag?: string | null): Promise<Response> {
    return this.patchImpl(
      'system/settings/user',
      changes,
      undefined,
      etag ? { headers: { 'If-Match': etag } } : undefined,
    );
  }

  /**
   * Reset the costmap on the robot.
   */
  async resetCostmap(): Promise<Response> {
    return this.postImpl('services/occupancy_grid_server/reset', {});
  }

  /**
   * Get device params (prod or dev) as YAML text.
   */
  async getDeviceParams(type: 'prod' | 'dev'): Promise<string> {
    const res = await this.get(`device/params/${type}`);
    return res.text();
  }

  /**
   * Update device params (prod or dev) with YAML content.
   */
  async updateDeviceParams(type: 'prod' | 'dev', yamlContent: string): Promise<Response> {
    const base = this.getConfig().getApiBase();
    const fullUrl = `${base}/device/params/${type}`;
    const cb = this.getConfig().onApiCalled;
    if (cb) cb({ method: 'PUT', url: fullUrl, payload: yamlContent });
    const res = await fetch(fullUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/yaml' },
      credentials: 'include',
      body: yamlContent,
    });
    if (cb) cb({ method: 'PUT', url: fullUrl, payload: yamlContent, status: res.status });
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new Error(detail);
    }
    return res;
  }

  /**
   * Fetch and decode a cartographer SubmapQueryV2 protobuf payload.
   * Returns null when the submap gateway reports 404.
   */
  async getSubmapQueryV2(
    uuid: string,
    trajectoryId: number,
    submapIndex: number,
    version: number,
    signal?: AbortSignal,
  ): Promise<SubmapQueryV2FetchResult | null> {
    const url = `ros/slam/submaps/${encodeURIComponent(uuid)}/${trajectoryId}/${submapIndex}?ver=${version}`;
    const base = this.getConfig().getApiBase();
    const fullUrl = `${base}/${url}`;
    const cb = this.getConfig().onApiCalled;
    if (cb) cb({ method: 'GET', url: fullUrl });
    const res = await fetch(fullUrl, {
      method: 'GET',
      headers: { Accept: 'application/x-protobuf' },
      credentials: 'include',
      signal,
    });
    if (cb) cb({ method: 'GET', url: fullUrl, status: res.status });

    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new ApiError(detail, res.status);
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    const message = ax_proto_msgs.slam.SubmapQueryV2Response.decode(buf);
    if (message.status && message.status.code !== 0) {
      throw new Error(
        `SubmapQueryV2 failed ${message.status.code}: ${message.status.message ?? ''}`,
      );
    }

    return {
      message,
      payloadLength: buf.byteLength,
    };
  }

  /**
   * Fetch the current SLAM map image.
   * Proxies to the `/slam/get_image` ROS service via the ros-service-forwarder.
   */
  async getMapImage(
    opts?: {
      trajectoryId?: number;
      resolution?: number;
      newTrajectoryOnly?: boolean;
    },
    signal?: AbortSignal,
  ): Promise<GetMapImageFetchResult | null> {
    const params = new URLSearchParams();
    if (opts?.trajectoryId !== undefined) params.set('trajectory_id', String(opts.trajectoryId));
    if (opts?.resolution !== undefined) params.set('resolution', String(opts.resolution));
    if (opts?.newTrajectoryOnly !== undefined)
      params.set('new_trajectory_only', String(opts.newTrajectoryOnly));

    const qs = params.toString();
    const url = `ros/slam/map_image${qs ? `?${qs}` : ''}`;
    const base = this.getConfig().getApiBase();
    const fullUrl = `${base}/${url}`;
    const cb = this.getConfig().onApiCalled;
    if (cb) cb({ method: 'GET', url: fullUrl });
    const res = await fetch(fullUrl, {
      method: 'GET',
      headers: { Accept: 'application/x-protobuf' },
      credentials: 'include',
      signal,
    });
    if (cb) cb({ method: 'GET', url: fullUrl, status: res.status });

    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new ApiError(detail, res.status);
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    const message = ax_proto_msgs.slam.GetMapImageResponse.decode(buf);

    return {
      message,
      payloadLength: buf.byteLength,
    };
  }

  /**
   * Plan a primary route between two poses.
   * POST /ros/navi/plan_route — proxies to the `/plan_route` ROS service.
   *
   * Available since version 2.16.0. Older robots answer `404`.
   *
   * Planning failures (start or end out of map, unreachable goal, map not ready)
   * are business results: they resolve with `message.fail_reason` other than
   * `NONE`, an `error_message`, and no points. Only transport failures throw.
   */
  async planRoute(
    start: RoutePlanPose,
    end: RoutePlanPose,
    signal?: AbortSignal,
  ): Promise<RoutePlanFetchResult> {
    const res = await this.doRequest('POST', 'ros/navi/plan_route', { start, end }, signal, {
      accept: 'protobuf',
    });
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new ApiError(detail, res.status);
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    const message = ax_proto_msgs.RoutePlanResponse.decode(buf);

    return {
      message,
      points: decodeRoutePlanPoints(message),
      payloadLength: buf.byteLength,
    };
  }

  /**
   * Get the current dynamic map overlays as a GeoJSON FeatureCollection.
   * GET /ros/map/overlays — proxies to the /get_map_overlays ROS service.
   */
  async getMapOverlays(signal?: AbortSignal): Promise<FeatureCollection> {
    const res = await this.getImpl('ros/map/overlays', signal);
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new ApiError(detail, res.status);
    }
    return res.json();
  }

  /**
   * Replace the dynamic map overlays with a GeoJSON FeatureCollection.
   * PUT /ros/map/overlays — proxies to the /set_map_overlays ROS service.
   */
  async setMapOverlays(
    overlays: FeatureCollection,
    signal?: AbortSignal,
  ): Promise<{ success: boolean; message?: string }> {
    const res = await this.putImpl('ros/map/overlays', overlays, signal);
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new ApiError(detail, res.status);
    }
    return res.json();
  }

  /**
   * Get the dynamic traffic info (no-passing zones) of the current map.
   * GET /ros/map/traffic_info — proxies to the /get_traffic_info ROS service.
   */
  async getTrafficInfo(signal?: AbortSignal): Promise<TrafficInfo> {
    const res = await this.getImpl('ros/map/traffic_info', signal);
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new ApiError(detail, res.status);
    }
    return res.json();
  }

  /**
   * Replace the dynamic traffic info (no-passing zones) of the current map.
   * PUT /ros/map/traffic_info — proxies to the /set_traffic_info ROS service.
   */
  async setTrafficInfo(
    trafficInfo: TrafficInfo,
    signal?: AbortSignal,
  ): Promise<{ success: boolean; message?: string }> {
    const res = await this.putImpl('ros/map/traffic_info', trafficInfo, signal);
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new ApiError(detail, res.status);
    }
    return res.json();
  }

  /**
   * Clear the IMU gyro scale calibration, marking the gyro as not calibrated.
   * POST /ros/imu/clear_gyro_scale — proxies to the /imu/clear_gyro_scale ROS service.
   */
  async clearGyroScale(): Promise<boolean> {
    return this.apiCall(
      () => this.postImpl('ros/imu/clear_gyro_scale', {}),
      'Clear Gyro Scale',
      false,
    );
  }

  // diagnostic logs

  /**
   * Query the kernel or robot diagnostic logs by keyword and optional time range.
   * GET /ros/diagnostics/kernel_logs or GET /ros/diagnostics/robot_logs.
   *
   * Older robots answer `404`.
   *
   * Throws `DiagnosticLogWarmingUpError` (status 503) while the log index is
   * still warming up; `retryAfterSec` states how long to wait before retrying.
   */
  async queryDiagnosticLogs(
    source: DiagnosticLogSource,
    options: DiagnosticLogQueryOptions,
    signal?: AbortSignal,
  ): Promise<DiagnosticLogQueryResponse> {
    const query = new URLSearchParams();
    for (const keyword of options.keywords) query.append('keyword', keyword);
    if (options.limit !== undefined) query.set('limit', String(options.limit));
    if (options.startTime !== undefined) query.set('start_time', String(options.startTime));
    if (options.endTime !== undefined) query.set('end_time', String(options.endTime));

    const qs = query.toString();
    const url = `ros/diagnostics/${source}${qs ? `?${qs}` : ''}`;
    const res = await this.getImpl(url, signal);
    if (!res.ok) {
      if (res.status === 503) throw await this.diagnosticLogError(res);
      const detail = await this.extractErrorMessage(res);
      throw new ApiError(detail, res.status);
    }
    return res.json();
  }

  private async diagnosticLogError(res: Response): Promise<ApiError> {
    const text = (await res.text()).trim();
    let warmup: Partial<DiagnosticLogWarmupInfo> | null = null;
    try {
      warmup = JSON.parse(text);
    } catch {
      warmup = null;
    }
    if (warmup && typeof warmup.retry_after_sec === 'number') {
      return new DiagnosticLogWarmingUpError(
        warmup.error ?? text,
        warmup.retry_after_sec,
        warmup.indexed_files ?? 0,
        warmup.total_files ?? 0,
      );
    }
    return new ApiError(text || `${res.status} ${res.statusText}`, res.status);
  }

  // ========== Bag Player API ==========

  /**
   * Get bag player metadata (total messages, start/end time).
   * @param filename The bag filename
   * @param prefix The API prefix (bags or recording)
   * @param signal Optional abort signal
   * @returns Metadata about the bag file
   */
  async getBagPlayerMetadata(
    filename: string,
    prefix: BagPlayerPrefix = 'bags',
    signal?: AbortSignal,
  ): Promise<BagPlayerMetadata> {
    return this.apiCall(
      () => this.getImpl(`${prefix}/${encodeURIComponent(filename)}/player`, signal),
      'Get Bag Player Metadata',
      {} as BagPlayerMetadata,
    );
  }

  /**
   * Get a chunk of bag messages within a time range.
   * @param filename The bag filename
   * @param startTime Start timestamp (seconds)
   * @param endTime End timestamp (seconds)
   * @param prefix The API prefix (bags or recording)
   * @param signal Optional abort signal
   * @returns Chunk response with messages
   */
  async getBagPlayerChunk(
    filename: string,
    startTime: number,
    endTime: number,
    prefix: BagPlayerPrefix = 'bags',
    signal?: AbortSignal,
  ): Promise<BagPlayerChunkResponse> {
    const params = new URLSearchParams({
      start_time: startTime.toString(),
      end_time: endTime.toString(),
    });
    return this.apiCall(
      () => this.getImpl(`${prefix}/${encodeURIComponent(filename)}/player?${params}`, signal),
      'Get Bag Player Chunk',
      {} as BagPlayerChunkResponse,
    );
  }

  /**
   * Fetch the list of all published ROS topics with type, publisher count, and subscriber count.
   * GET /ros/rosmaster/topics
   */
  async getTopicList(signal?: AbortSignal): Promise<ax_proto_msgs.TopicListResponse> {
    const res = await this.getImpl('ros/rosmaster/topics', signal, { accept: 'protobuf' });
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new ApiError(detail, res.status);
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    return ax_proto_msgs.TopicListResponse.decode(buf);
  }

  /**
   * Get the list of currently published ROS topic names.
   * Available since version 2.12.0. Throws with status 400 if not supported.
   */
  async getPublishedTopicNames(signal?: AbortSignal): Promise<string[]> {
    const res = await this.getImpl('ros/rosmaster/topics/published_names', signal);
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new ApiError(detail, res.status);
    }
    const json = await res.json();
    return Array.isArray(json?.names) ? json.names : [];
  }

  async getRosParams(namespaces: readonly string[] = [], signal?: AbortSignal): Promise<Record<string, unknown>> {
    const query = new URLSearchParams();
    for (const namespace of namespaces) {
      query.append('ns', namespace);
    }

    const path = 'ros/rosmaster/params';
    const res = await this.getImpl(namespaces.length ? `${path}?${query}` : path, signal);
    if (!res.ok) {
      const detail = await this.extractErrorMessage(res);
      throw new ApiError(detail, res.status);
    }
    return (await res.json()).params;
  }

  /**
   * Get a stream of bag messages within a time range.
   * Unlike getBagPlayerChunk, this returns the raw Response for streaming.
   */
  async getBagPlayerChunkStream(
    filename: string,
    startTime: number,
    endTime: number,
    prefix: BagPlayerPrefix = 'bags',
    signal?: AbortSignal,
  ): Promise<Response> {
    const params = new URLSearchParams({
      start_time: startTime.toString(),
      end_time: endTime.toString(),
    });
    return this.get(`${prefix}/${encodeURIComponent(filename)}/player?${params}`, signal);
  }
}

/**
 * Singleton RobotApi instance.
 * Call `robotApi.init(config)` once at app startup to configure it.
 */
export const robotApi = new RobotApi();
