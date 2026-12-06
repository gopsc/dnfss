(function () {
	function username(value) {
		const normalizedValue = value.trim();

		if (!normalizedValue) {
			return { valid: false, message: '用户名不可为空', className: 'tip-red' };
		}
		if (normalizedValue.length > 20) {
			return { valid: false, message: '用户名不得长于20字符！', className: 'tip-yellow' };
		}

		return {
			valid: true,
			value: normalizedValue,
			message: '用户名格式正确',
			className: 'tip-green'
		};
	}

	function password(value, minLength) {
		const requiredLength = minLength || 1;

		if (!value) {
			return { valid: false, message: '密码不可为空！', className: 'tip-red' };
		}
		if (value.length < requiredLength) {
			return {
				valid: false,
				message: `密码至少${requiredLength}位字符！`,
				className: 'tip-red'
			};
		}

		return {
			valid: true,
			value,
			message: '密码格式正确',
			className: 'tip-green'
		};
	}

	/* 与服务端 PasswordValidator 同规则：8~128 位，且大写/小写/数字/特殊字符至少含 3 类。
	 * 注册/重置密码用此函数，避免提交后才被服务端拒绝；登录仍用 password()（兼容旧弱密码） */
	function passwordPolicy(value) {
		if (!value) {
			return { valid: false, message: '密码不可为空！', className: 'tip-red' };
		}
		if (value.length < 8) {
			return { valid: false, message: '密码至少8位字符！', className: 'tip-red' };
		}
		if (value.length > 128) {
			return { valid: false, message: '密码不得超过128位字符！', className: 'tip-red' };
		}
		const missing = [];
		if (!/[A-Z]/.test(value)) missing.push('大写字母');
		if (!/[a-z]/.test(value)) missing.push('小写字母');
		if (!/[0-9]/.test(value)) missing.push('数字');
		if (!/[^A-Za-z0-9]/.test(value)) missing.push('特殊字符');
		if (missing.length > 1) {
			return {
				valid: false,
				message: '大写/小写/数字/特殊字符需至少含3类，还缺：' + missing.join('、'),
				className: 'tip-yellow'
			};
		}
		return { valid: true, value, message: '密码格式正确', className: 'tip-green' };
	}

	function email(value) {
		const normalizedValue = value.trim();
		const emailPattern = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

		if (!normalizedValue) {
			return { valid: false, message: '邮箱不可为空！', className: 'tip-red' };
		}
		if (!emailPattern.test(normalizedValue)) {
			return { valid: false, message: '邮箱格式不正确！', className: 'tip-yellow' };
		}

		return {
			valid: true,
			value: normalizedValue,
			message: '邮箱格式正确',
			className: 'tip-green'
		};
	}

	function note_title(value) {
		return true;
	}

	function note_content(value) {
		return true;
	}

	window.FormValidators = { username, password, email, passwordPolicy };

	/* ca 认证接口错误码 → 中文文案（服务端错误 JSON 含 code 字段）。
	 * 服务端消息已是中文时（如 smtp 冷却文案透传）原样保留 */
	const AUTH_ZH = {
		2001: '登录请求过于频繁，请 5 分钟后再试',
		2002: '登录请求参数错误',
		2101: '邮箱或密码错误',
		2102: '登录失败，请稍后重试',
		2103: '账号已被停用，请联系管理员',
		2201: '图形验证码错误，点击图片刷新后重试',
		2202: '注册失败，请稍后重试',
		3001: '注册请求过于频繁，请稍后再试',
		3002: '请求参数错误',
		3003: '密码至少8位，且需含大写/小写/数字/特殊字符中至少3类',
		3004: '邮箱格式不正确',
		3005: '请先获取邮箱验证码',
		3006: '邮箱验证码错误或已过期，请重新获取',
		3007: '请先输入图形验证码',
		3101: '验证码请求过于频繁，请 10 分钟后再试',
		3102: '邮件服务暂不可用，请稍后重试',
		3103: '验证码发送失败，请稍后重试',
		3104: '该邮箱验证码请求过于频繁，请稍后再试',
		3105: '该邮箱今日验证码次数已用完，请明天再试',
		3201: '验证码请求过于频繁，请 10 分钟后再试',
		4001: '请求过于频繁，请稍后再试',
		4002: '登录已失效，请重新登录',
		4003: '登录已失效，请重新登录',
		4004: '登录已失效，请重新登录',
		4005: '登录已失效，请重新登录',
		4007: '账号已被停用，请联系管理员',
		4008: '登录刷新失败，请重新登录'
	};
	window.ApiErrors = {
		zh(result, status, fallback) {
			const msg = result && result.message;
			if (msg && /[一-龥]/.test(msg)) return msg;
			const code = result && result.code;
			if (status === 429 && code === 3103) return '发送过于频繁，请稍后再试';
			/* 2001 同时用于登录限流(429)与参数错误(400)，按状态区分 */
			if (code === 2001 && status !== 429) return '登录请求参数错误';
			return AUTH_ZH[code] || fallback || msg || '操作失败，请稍后重试';
		}
	};
}());

/* WAF 拦截识别：waf 命中规则时返回 403 + 纯文本 "blocked by WAF"
 * （见 waf/internal/proxy/proxy.go block()）；gateway 的 403（Target-Url
 * 白名单拒绝）body 为 JSON 错误消息，不含此特征，不会误判。 */
window.WafTip = {
	MESSAGE: '请求被 WAF 安全规则拦截，请检查输入内容',
	isBlocked(res, responseText) {
		return res.status === 403
			&& typeof responseText === 'string'
			&& responseText.indexOf('blocked by WAF') !== -1;
	}
};
