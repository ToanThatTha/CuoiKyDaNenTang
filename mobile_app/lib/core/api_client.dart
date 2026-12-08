import 'package:dio/dio.dart';

import 'config.dart';
import 'storage.dart';

/// Lỗi API đã được chuẩn hóa (message tiếng Việt từ backend)
class ApiException implements Exception {
  final String message;
  final String? code;
  final int? status;
  ApiException(this.message, {this.code, this.status});

  @override
  String toString() => message;

  static ApiException from(Object e) {
    if (e is ApiException) return e;
    if (e is DioException) {
      final data = e.response?.data;
      if (data is Map && data['message'] != null) {
        return ApiException(data['message'].toString(), code: data['code']?.toString(), status: e.response?.statusCode);
      }
      switch (e.type) {
        case DioExceptionType.connectionTimeout:
        case DioExceptionType.receiveTimeout:
        case DioExceptionType.sendTimeout:
          return ApiException('Máy chủ phản hồi quá lâu, vui lòng thử lại');
        case DioExceptionType.connectionError:
          return ApiException('Không kết nối được máy chủ (${AppConfig.apiUrl}). Kiểm tra backend và địa chỉ API.');
        default:
          return ApiException('Lỗi kết nối (${e.response?.statusCode ?? e.type.name})', status: e.response?.statusCode);
      }
    }
    return ApiException(e.toString());
  }
}

/// HTTP client dùng Dio: tự gắn JWT, tự làm mới token khi hết hạn.
class ApiClient {
  ApiClient._() {
    _dio.interceptors.add(QueuedInterceptorsWrapper(
      onRequest: (options, handler) async {
        final token = await TokenStorage.accessToken;
        if (token != null && options.headers['Authorization'] == null) {
          options.headers['Authorization'] = 'Bearer $token';
        }
        handler.next(options);
      },
      onError: (e, handler) async {
        final isAuthCall = e.requestOptions.path.startsWith('/auth/');
        final alreadyRetried = e.requestOptions.extra['retried'] == true;
        if (e.response?.statusCode == 401 && !isAuthCall && !alreadyRetried) {
          final ok = await _refresh();
          if (ok) {
            final opts = e.requestOptions;
            opts.extra['retried'] = true;
            opts.headers['Authorization'] = 'Bearer ${await TokenStorage.accessToken}';
            try {
              // Dùng Dio riêng (không interceptor) để tránh kẹt hàng đợi của QueuedInterceptor
              final res = await _retryDio.fetch(opts);
              handler.resolve(res);
            } on DioException catch (err) {
              handler.next(err);
            }
            return;
          }
          await TokenStorage.clear();
          onSessionExpired?.call();
        } else if (e.response?.data is Map && e.response?.data['code'] == 'ACCOUNT_LOCKED') {
          await TokenStorage.clear();
          onSessionExpired?.call();
        }
        handler.next(e);
      },
    ));
  }

  static final ApiClient instance = ApiClient._();

  /// Gọi khi phiên đăng nhập hết hạn hẳn (AuthProvider đăng ký để quay về màn đăng nhập)
  void Function()? onSessionExpired;

  final Dio _dio = Dio(BaseOptions(
    baseUrl: AppConfig.apiUrl,
    connectTimeout: const Duration(seconds: 15),
    receiveTimeout: const Duration(seconds: 20),
    headers: {'Content-Type': 'application/json'},
  ));

  final Dio _retryDio = Dio(BaseOptions(baseUrl: AppConfig.apiUrl));

  Future<bool> _refresh() async {
    final refresh = await TokenStorage.refreshToken;
    if (refresh == null) return false;
    try {
      final res = await Dio(BaseOptions(baseUrl: AppConfig.apiUrl)).post('/auth/refresh', data: {'refreshToken': refresh});
      await TokenStorage.save(res.data['accessToken'] as String, res.data['refreshToken'] as String);
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<dynamic> get(String path, {Map<String, dynamic>? query}) => _wrap(() => _dio.get(path, queryParameters: _clean(query)));
  Future<dynamic> post(String path, {Object? data}) => _wrap(() => _dio.post(path, data: data));
  Future<dynamic> patch(String path, {Object? data}) => _wrap(() => _dio.patch(path, data: data));

  Map<String, dynamic>? _clean(Map<String, dynamic>? q) {
    if (q == null) return null;
    final m = Map<String, dynamic>.from(q);
    m.removeWhere((k, v) => v == null || (v is String && v.isEmpty));
    return m;
  }

  Future<dynamic> _wrap(Future<Response> Function() fn) async {
    try {
      final res = await fn();
      return res.data;
    } catch (e) {
      throw ApiException.from(e);
    }
  }
}

final api = ApiClient.instance;
