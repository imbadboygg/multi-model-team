import { createRequire as __m3tCodexCreateRequire } from 'node:module';
const require = __m3tCodexCreateRequire(import.meta.url);
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/codex/dashboard-cli.ts
import { existsSync as existsSync5, realpathSync } from "node:fs";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// src/core/security.ts
import { isMainThread } from "node:worker_threads";
var MASK = "[REDACTED]";
var SENSITIVE_ENV_VARS = [
  "OPENAI_API_KEY",
  "CODEX_API_KEY",
  "DEEPSEEK_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_API_KEY",
  "DASHSCOPE_API_KEY",
  "MOONSHOT_API_KEY",
  "ZHIPUAI_API_KEY",
  "ARK_API_KEY",
  "SILICONFLOW_API_KEY",
  "OPENROUTER_API_KEY",
  "GEMINI_API_KEY",
  "ZHIPU_CODING_API_KEY",
  "DASHSCOPE_CODING_API_KEY",
  "ARK_CODING_API_KEY",
  "MOONSHOT_CODING_API_KEY",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_SESSION_TOKEN"
];
var SENSITIVE_KEY_ASSIGN = /(\\{0,4}["']?\b(?:[A-Z0-9]+[_-])*(?:api[_-]?key|auth[_-]?token|access[_-]?token|refresh[_-]?token|secret[_-]?access[_-]?key|session[_-]?token|token|password|passwd|secret)\b\\{0,4}["']?[ \t]*[:=][ \t]*)/gi;
var SECRET_NAME = /^(?!AWS_)[A-Z][A-Z0-9_]*_(?:API_KEY|API_TOKEN|AUTH_TOKEN)$/;
var runtimeSecrets = /* @__PURE__ */ new Set();
function variants(value) {
  const values = [value, JSON.stringify(value).slice(1, -1)];
  try {
    values.push(encodeURIComponent(value));
  } catch {
  }
  return values;
}
function registerRuntimeSecret(value) {
  if (value.length < 6 || runtimeSecrets.has(value)) return;
  for (const variant of variants(value)) runtimeSecrets.add(variant);
}
function redactStructured(value, scrub = (s) => redactSecrets(s)) {
  if (typeof value === "string") return scrub(value);
  if (Array.isArray(value)) return value.map((v) => redactStructured(v, scrub));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [scrub(k), redactStructured(v, scrub)]));
  }
  return value;
}
function redactSensitiveAssignments(text) {
  SENSITIVE_KEY_ASSIGN.lastIndex = 0;
  let result = "";
  let cursor = 0;
  let match;
  while ((match = SENSITIVE_KEY_ASSIGN.exec(text)) !== null) {
    const valStart = match.index + match[0].length;
    if (valStart < cursor) continue;
    result += text.slice(cursor, valStart);
    let bs = 0;
    while (valStart + bs < text.length && text[valStart + bs] === "\\") bs++;
    const openQuote = text[valStart + bs];
    if (openQuote === '"' || openQuote === "'") {
      let i = valStart + bs + 1;
      let end = text.length;
      while (i < text.length && text[i] !== "\r" && text[i] !== "\n") {
        if (text[i] === openQuote) {
          let prevBs = 0;
          while (i - 1 - prevBs >= valStart + bs + 1 && text[i - 1 - prevBs] === "\\") prevBs++;
          if (prevBs === bs) {
            const next = text[i + 1];
            const validEnd = next === void 0 || (bs > 0 ? /[,}\])&;<>\r\n]/.test(next) : /[\s,}\])&;<>\r\n]/.test(next));
            if (validEnd) {
              end = i + 1;
              break;
            }
          }
        }
        i++;
      }
      if (end === text.length) {
        while (i < text.length && text[i] !== "\r" && text[i] !== "\n") i++;
        end = i;
      }
      result += MASK;
      cursor = end;
      SENSITIVE_KEY_ASSIGN.lastIndex = end;
    } else {
      let i = valStart;
      while (i < text.length && !/[\s,;}&\r\n]/.test(text[i])) i++;
      result += MASK;
      cursor = i;
      SENSITIVE_KEY_ASSIGN.lastIndex = i;
    }
  }
  result += text.slice(cursor);
  return result;
}
function credentialValue(name, env = process.env, platform = process.platform) {
  const nativeWindows = isMainThread && env === process.env && process.platform === "win32";
  const key = platform === "win32" && !nativeWindows && env[name] === void 0 ? Object.keys(env).find((k) => k.toUpperCase() === name.toUpperCase()) : name;
  return key ? env[key]?.trim() || void 0 : void 0;
}
function safeSetting(value, extraKeys = []) {
  return !/[\x00-\x1f]/.test(value) && redactSecrets(value, extraKeys) === value && ![...SENSITIVE_ENV_VARS, ...extraKeys].some((key) => {
    const secret = credentialValue(key);
    return secret && value.includes(secret);
  });
}
function redactSecrets(text, extraKeys = []) {
  let out = text;
  const secrets = new Set(runtimeSecrets);
  for (const key of [...SENSITIVE_ENV_VARS, ...extraKeys]) {
    const val = credentialValue(key);
    if (val && val.length >= 6) for (const variant of variants(val)) secrets.add(variant);
  }
  for (const value of [...secrets].sort((a, b) => b.length - a.length)) {
    if (out.includes(value)) out = out.replaceAll(value, MASK);
  }
  out = out.replace(/-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----|$)/gi, MASK).replace(/\b(?:Bearer|Basic)[ \t]+[^\s,;"'<>\\]+/gi, MASK).replace(/(\b[a-z][a-z0-9+.-]*:\/\/)([^:@/\s\\]*:[^@/\s\\]+)@/gi, "$1" + MASK + "@").replace(/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, MASK);
  out = redactSensitiveAssignments(out);
  out = out.replace(/\b(?:sk-(?:proj-|ant-)?|gh[pousr]_|github_pat_|xox[baprs]-)[a-z0-9_.-]+/gi, MASK);
  return out;
}

// src/codex/dashboard-server.ts
import { createHash as createHash3, randomBytes as randomBytes2, timingSafeEqual } from "node:crypto";
import { spawn as spawn3 } from "node:child_process";
import { existsSync as existsSync4, readFileSync as readFileSync7, rmSync as rmSync6 } from "node:fs";
import { createServer } from "node:http";
import { dirname as dirname3, join as join8 } from "node:path";
import { fileURLToPath } from "node:url";

// node_modules/zod/v3/external.js
var external_exports = {};
__export(external_exports, {
  BRAND: () => BRAND,
  DIRTY: () => DIRTY,
  EMPTY_PATH: () => EMPTY_PATH,
  INVALID: () => INVALID,
  NEVER: () => NEVER,
  OK: () => OK,
  ParseStatus: () => ParseStatus,
  Schema: () => ZodType,
  ZodAny: () => ZodAny,
  ZodArray: () => ZodArray,
  ZodBigInt: () => ZodBigInt,
  ZodBoolean: () => ZodBoolean,
  ZodBranded: () => ZodBranded,
  ZodCatch: () => ZodCatch,
  ZodDate: () => ZodDate,
  ZodDefault: () => ZodDefault,
  ZodDiscriminatedUnion: () => ZodDiscriminatedUnion,
  ZodEffects: () => ZodEffects,
  ZodEnum: () => ZodEnum,
  ZodError: () => ZodError,
  ZodFirstPartyTypeKind: () => ZodFirstPartyTypeKind,
  ZodFunction: () => ZodFunction,
  ZodIntersection: () => ZodIntersection,
  ZodIssueCode: () => ZodIssueCode,
  ZodLazy: () => ZodLazy,
  ZodLiteral: () => ZodLiteral,
  ZodMap: () => ZodMap,
  ZodNaN: () => ZodNaN,
  ZodNativeEnum: () => ZodNativeEnum,
  ZodNever: () => ZodNever,
  ZodNull: () => ZodNull,
  ZodNullable: () => ZodNullable,
  ZodNumber: () => ZodNumber,
  ZodObject: () => ZodObject,
  ZodOptional: () => ZodOptional,
  ZodParsedType: () => ZodParsedType,
  ZodPipeline: () => ZodPipeline,
  ZodPromise: () => ZodPromise,
  ZodReadonly: () => ZodReadonly,
  ZodRecord: () => ZodRecord,
  ZodSchema: () => ZodType,
  ZodSet: () => ZodSet,
  ZodString: () => ZodString,
  ZodSymbol: () => ZodSymbol,
  ZodTransformer: () => ZodEffects,
  ZodTuple: () => ZodTuple,
  ZodType: () => ZodType,
  ZodUndefined: () => ZodUndefined,
  ZodUnion: () => ZodUnion,
  ZodUnknown: () => ZodUnknown,
  ZodVoid: () => ZodVoid,
  addIssueToContext: () => addIssueToContext,
  any: () => anyType,
  array: () => arrayType,
  bigint: () => bigIntType,
  boolean: () => booleanType,
  coerce: () => coerce,
  custom: () => custom,
  date: () => dateType,
  datetimeRegex: () => datetimeRegex,
  defaultErrorMap: () => en_default,
  discriminatedUnion: () => discriminatedUnionType,
  effect: () => effectsType,
  enum: () => enumType,
  function: () => functionType,
  getErrorMap: () => getErrorMap,
  getParsedType: () => getParsedType,
  instanceof: () => instanceOfType,
  intersection: () => intersectionType,
  isAborted: () => isAborted,
  isAsync: () => isAsync,
  isDirty: () => isDirty,
  isValid: () => isValid,
  late: () => late,
  lazy: () => lazyType,
  literal: () => literalType,
  makeIssue: () => makeIssue,
  map: () => mapType,
  nan: () => nanType,
  nativeEnum: () => nativeEnumType,
  never: () => neverType,
  null: () => nullType,
  nullable: () => nullableType,
  number: () => numberType,
  object: () => objectType,
  objectUtil: () => objectUtil,
  oboolean: () => oboolean,
  onumber: () => onumber,
  optional: () => optionalType,
  ostring: () => ostring,
  pipeline: () => pipelineType,
  preprocess: () => preprocessType,
  promise: () => promiseType,
  quotelessJson: () => quotelessJson,
  record: () => recordType,
  set: () => setType,
  setErrorMap: () => setErrorMap,
  strictObject: () => strictObjectType,
  string: () => stringType,
  symbol: () => symbolType,
  transformer: () => effectsType,
  tuple: () => tupleType,
  undefined: () => undefinedType,
  union: () => unionType,
  unknown: () => unknownType,
  util: () => util,
  void: () => voidType
});

// node_modules/zod/v3/helpers/util.js
var util;
(function(util2) {
  util2.assertEqual = (_) => {
  };
  function assertIs(_arg) {
  }
  util2.assertIs = assertIs;
  function assertNever(_x) {
    throw new Error();
  }
  util2.assertNever = assertNever;
  util2.arrayToEnum = (items) => {
    const obj = {};
    for (const item of items) {
      obj[item] = item;
    }
    return obj;
  };
  util2.getValidEnumValues = (obj) => {
    const validKeys = util2.objectKeys(obj).filter((k) => typeof obj[obj[k]] !== "number");
    const filtered = {};
    for (const k of validKeys) {
      filtered[k] = obj[k];
    }
    return util2.objectValues(filtered);
  };
  util2.objectValues = (obj) => {
    return util2.objectKeys(obj).map(function(e) {
      return obj[e];
    });
  };
  util2.objectKeys = typeof Object.keys === "function" ? (obj) => Object.keys(obj) : (object) => {
    const keys = [];
    for (const key in object) {
      if (Object.prototype.hasOwnProperty.call(object, key)) {
        keys.push(key);
      }
    }
    return keys;
  };
  util2.find = (arr, checker) => {
    for (const item of arr) {
      if (checker(item))
        return item;
    }
    return void 0;
  };
  util2.isInteger = typeof Number.isInteger === "function" ? (val) => Number.isInteger(val) : (val) => typeof val === "number" && Number.isFinite(val) && Math.floor(val) === val;
  function joinValues(array, separator = " | ") {
    return array.map((val) => typeof val === "string" ? `'${val}'` : val).join(separator);
  }
  util2.joinValues = joinValues;
  util2.jsonStringifyReplacer = (_, value) => {
    if (typeof value === "bigint") {
      return value.toString();
    }
    return value;
  };
})(util || (util = {}));
var objectUtil;
(function(objectUtil2) {
  objectUtil2.mergeShapes = (first, second) => {
    return {
      ...first,
      ...second
      // second overwrites first
    };
  };
})(objectUtil || (objectUtil = {}));
var ZodParsedType = util.arrayToEnum([
  "string",
  "nan",
  "number",
  "integer",
  "float",
  "boolean",
  "date",
  "bigint",
  "symbol",
  "function",
  "undefined",
  "null",
  "array",
  "object",
  "unknown",
  "promise",
  "void",
  "never",
  "map",
  "set"
]);
var getParsedType = (data) => {
  const t = typeof data;
  switch (t) {
    case "undefined":
      return ZodParsedType.undefined;
    case "string":
      return ZodParsedType.string;
    case "number":
      return Number.isNaN(data) ? ZodParsedType.nan : ZodParsedType.number;
    case "boolean":
      return ZodParsedType.boolean;
    case "function":
      return ZodParsedType.function;
    case "bigint":
      return ZodParsedType.bigint;
    case "symbol":
      return ZodParsedType.symbol;
    case "object":
      if (Array.isArray(data)) {
        return ZodParsedType.array;
      }
      if (data === null) {
        return ZodParsedType.null;
      }
      if (data.then && typeof data.then === "function" && data.catch && typeof data.catch === "function") {
        return ZodParsedType.promise;
      }
      if (typeof Map !== "undefined" && data instanceof Map) {
        return ZodParsedType.map;
      }
      if (typeof Set !== "undefined" && data instanceof Set) {
        return ZodParsedType.set;
      }
      if (typeof Date !== "undefined" && data instanceof Date) {
        return ZodParsedType.date;
      }
      return ZodParsedType.object;
    default:
      return ZodParsedType.unknown;
  }
};

// node_modules/zod/v3/ZodError.js
var ZodIssueCode = util.arrayToEnum([
  "invalid_type",
  "invalid_literal",
  "custom",
  "invalid_union",
  "invalid_union_discriminator",
  "invalid_enum_value",
  "unrecognized_keys",
  "invalid_arguments",
  "invalid_return_type",
  "invalid_date",
  "invalid_string",
  "too_small",
  "too_big",
  "invalid_intersection_types",
  "not_multiple_of",
  "not_finite"
]);
var quotelessJson = (obj) => {
  const json = JSON.stringify(obj, null, 2);
  return json.replace(/"([^"]+)":/g, "$1:");
};
var ZodError = class _ZodError extends Error {
  get errors() {
    return this.issues;
  }
  constructor(issues) {
    super();
    this.issues = [];
    this.addIssue = (sub) => {
      this.issues = [...this.issues, sub];
    };
    this.addIssues = (subs = []) => {
      this.issues = [...this.issues, ...subs];
    };
    const actualProto = new.target.prototype;
    if (Object.setPrototypeOf) {
      Object.setPrototypeOf(this, actualProto);
    } else {
      this.__proto__ = actualProto;
    }
    this.name = "ZodError";
    this.issues = issues;
  }
  format(_mapper) {
    const mapper = _mapper || function(issue) {
      return issue.message;
    };
    const fieldErrors = { _errors: [] };
    const processError = (error) => {
      for (const issue of error.issues) {
        if (issue.code === "invalid_union") {
          issue.unionErrors.map(processError);
        } else if (issue.code === "invalid_return_type") {
          processError(issue.returnTypeError);
        } else if (issue.code === "invalid_arguments") {
          processError(issue.argumentsError);
        } else if (issue.path.length === 0) {
          fieldErrors._errors.push(mapper(issue));
        } else {
          let curr = fieldErrors;
          let i = 0;
          while (i < issue.path.length) {
            const el = issue.path[i];
            const terminal = i === issue.path.length - 1;
            if (!terminal) {
              curr[el] = curr[el] || { _errors: [] };
            } else {
              curr[el] = curr[el] || { _errors: [] };
              curr[el]._errors.push(mapper(issue));
            }
            curr = curr[el];
            i++;
          }
        }
      }
    };
    processError(this);
    return fieldErrors;
  }
  static assert(value) {
    if (!(value instanceof _ZodError)) {
      throw new Error(`Not a ZodError: ${value}`);
    }
  }
  toString() {
    return this.message;
  }
  get message() {
    return JSON.stringify(this.issues, util.jsonStringifyReplacer, 2);
  }
  get isEmpty() {
    return this.issues.length === 0;
  }
  flatten(mapper = (issue) => issue.message) {
    const fieldErrors = {};
    const formErrors = [];
    for (const sub of this.issues) {
      if (sub.path.length > 0) {
        const firstEl = sub.path[0];
        fieldErrors[firstEl] = fieldErrors[firstEl] || [];
        fieldErrors[firstEl].push(mapper(sub));
      } else {
        formErrors.push(mapper(sub));
      }
    }
    return { formErrors, fieldErrors };
  }
  get formErrors() {
    return this.flatten();
  }
};
ZodError.create = (issues) => {
  const error = new ZodError(issues);
  return error;
};

// node_modules/zod/v3/locales/en.js
var errorMap = (issue, _ctx) => {
  let message;
  switch (issue.code) {
    case ZodIssueCode.invalid_type:
      if (issue.received === ZodParsedType.undefined) {
        message = "Required";
      } else {
        message = `Expected ${issue.expected}, received ${issue.received}`;
      }
      break;
    case ZodIssueCode.invalid_literal:
      message = `Invalid literal value, expected ${JSON.stringify(issue.expected, util.jsonStringifyReplacer)}`;
      break;
    case ZodIssueCode.unrecognized_keys:
      message = `Unrecognized key(s) in object: ${util.joinValues(issue.keys, ", ")}`;
      break;
    case ZodIssueCode.invalid_union:
      message = `Invalid input`;
      break;
    case ZodIssueCode.invalid_union_discriminator:
      message = `Invalid discriminator value. Expected ${util.joinValues(issue.options)}`;
      break;
    case ZodIssueCode.invalid_enum_value:
      message = `Invalid enum value. Expected ${util.joinValues(issue.options)}, received '${issue.received}'`;
      break;
    case ZodIssueCode.invalid_arguments:
      message = `Invalid function arguments`;
      break;
    case ZodIssueCode.invalid_return_type:
      message = `Invalid function return type`;
      break;
    case ZodIssueCode.invalid_date:
      message = `Invalid date`;
      break;
    case ZodIssueCode.invalid_string:
      if (typeof issue.validation === "object") {
        if ("includes" in issue.validation) {
          message = `Invalid input: must include "${issue.validation.includes}"`;
          if (typeof issue.validation.position === "number") {
            message = `${message} at one or more positions greater than or equal to ${issue.validation.position}`;
          }
        } else if ("startsWith" in issue.validation) {
          message = `Invalid input: must start with "${issue.validation.startsWith}"`;
        } else if ("endsWith" in issue.validation) {
          message = `Invalid input: must end with "${issue.validation.endsWith}"`;
        } else {
          util.assertNever(issue.validation);
        }
      } else if (issue.validation !== "regex") {
        message = `Invalid ${issue.validation}`;
      } else {
        message = "Invalid";
      }
      break;
    case ZodIssueCode.too_small:
      if (issue.type === "array")
        message = `Array must contain ${issue.exact ? "exactly" : issue.inclusive ? `at least` : `more than`} ${issue.minimum} element(s)`;
      else if (issue.type === "string")
        message = `String must contain ${issue.exact ? "exactly" : issue.inclusive ? `at least` : `over`} ${issue.minimum} character(s)`;
      else if (issue.type === "number")
        message = `Number must be ${issue.exact ? `exactly equal to ` : issue.inclusive ? `greater than or equal to ` : `greater than `}${issue.minimum}`;
      else if (issue.type === "bigint")
        message = `Number must be ${issue.exact ? `exactly equal to ` : issue.inclusive ? `greater than or equal to ` : `greater than `}${issue.minimum}`;
      else if (issue.type === "date")
        message = `Date must be ${issue.exact ? `exactly equal to ` : issue.inclusive ? `greater than or equal to ` : `greater than `}${new Date(Number(issue.minimum))}`;
      else
        message = "Invalid input";
      break;
    case ZodIssueCode.too_big:
      if (issue.type === "array")
        message = `Array must contain ${issue.exact ? `exactly` : issue.inclusive ? `at most` : `less than`} ${issue.maximum} element(s)`;
      else if (issue.type === "string")
        message = `String must contain ${issue.exact ? `exactly` : issue.inclusive ? `at most` : `under`} ${issue.maximum} character(s)`;
      else if (issue.type === "number")
        message = `Number must be ${issue.exact ? `exactly` : issue.inclusive ? `less than or equal to` : `less than`} ${issue.maximum}`;
      else if (issue.type === "bigint")
        message = `BigInt must be ${issue.exact ? `exactly` : issue.inclusive ? `less than or equal to` : `less than`} ${issue.maximum}`;
      else if (issue.type === "date")
        message = `Date must be ${issue.exact ? `exactly` : issue.inclusive ? `smaller than or equal to` : `smaller than`} ${new Date(Number(issue.maximum))}`;
      else
        message = "Invalid input";
      break;
    case ZodIssueCode.custom:
      message = `Invalid input`;
      break;
    case ZodIssueCode.invalid_intersection_types:
      message = `Intersection results could not be merged`;
      break;
    case ZodIssueCode.not_multiple_of:
      message = `Number must be a multiple of ${issue.multipleOf}`;
      break;
    case ZodIssueCode.not_finite:
      message = "Number must be finite";
      break;
    default:
      message = _ctx.defaultError;
      util.assertNever(issue);
  }
  return { message };
};
var en_default = errorMap;

// node_modules/zod/v3/errors.js
var overrideErrorMap = en_default;
function setErrorMap(map) {
  overrideErrorMap = map;
}
function getErrorMap() {
  return overrideErrorMap;
}

// node_modules/zod/v3/helpers/parseUtil.js
var makeIssue = (params) => {
  const { data, path, errorMaps, issueData } = params;
  const fullPath = [...path, ...issueData.path || []];
  const fullIssue = {
    ...issueData,
    path: fullPath
  };
  if (issueData.message !== void 0) {
    return {
      ...issueData,
      path: fullPath,
      message: issueData.message
    };
  }
  let errorMessage = "";
  const maps = errorMaps.filter((m) => !!m).slice().reverse();
  for (const map of maps) {
    errorMessage = map(fullIssue, { data, defaultError: errorMessage }).message;
  }
  return {
    ...issueData,
    path: fullPath,
    message: errorMessage
  };
};
var EMPTY_PATH = [];
function addIssueToContext(ctx, issueData) {
  const overrideMap = getErrorMap();
  const issue = makeIssue({
    issueData,
    data: ctx.data,
    path: ctx.path,
    errorMaps: [
      ctx.common.contextualErrorMap,
      // contextual error map is first priority
      ctx.schemaErrorMap,
      // then schema-bound map if available
      overrideMap,
      // then global override map
      overrideMap === en_default ? void 0 : en_default
      // then global default map
    ].filter((x) => !!x)
  });
  ctx.common.issues.push(issue);
}
var ParseStatus = class _ParseStatus {
  constructor() {
    this.value = "valid";
  }
  dirty() {
    if (this.value === "valid")
      this.value = "dirty";
  }
  abort() {
    if (this.value !== "aborted")
      this.value = "aborted";
  }
  static mergeArray(status, results) {
    const arrayValue = [];
    for (const s of results) {
      if (s.status === "aborted")
        return INVALID;
      if (s.status === "dirty")
        status.dirty();
      arrayValue.push(s.value);
    }
    return { status: status.value, value: arrayValue };
  }
  static async mergeObjectAsync(status, pairs) {
    const syncPairs = [];
    for (const pair of pairs) {
      const key = await pair.key;
      const value = await pair.value;
      syncPairs.push({
        key,
        value
      });
    }
    return _ParseStatus.mergeObjectSync(status, syncPairs);
  }
  static mergeObjectSync(status, pairs) {
    const finalObject = {};
    for (const pair of pairs) {
      const { key, value } = pair;
      if (key.status === "aborted")
        return INVALID;
      if (value.status === "aborted")
        return INVALID;
      if (key.status === "dirty")
        status.dirty();
      if (value.status === "dirty")
        status.dirty();
      if (key.value !== "__proto__" && (typeof value.value !== "undefined" || pair.alwaysSet)) {
        finalObject[key.value] = value.value;
      }
    }
    return { status: status.value, value: finalObject };
  }
};
var INVALID = Object.freeze({
  status: "aborted"
});
var DIRTY = (value) => ({ status: "dirty", value });
var OK = (value) => ({ status: "valid", value });
var isAborted = (x) => x.status === "aborted";
var isDirty = (x) => x.status === "dirty";
var isValid = (x) => x.status === "valid";
var isAsync = (x) => typeof Promise !== "undefined" && x instanceof Promise;

// node_modules/zod/v3/helpers/errorUtil.js
var errorUtil;
(function(errorUtil2) {
  errorUtil2.errToObj = (message) => typeof message === "string" ? { message } : message || {};
  errorUtil2.toString = (message) => typeof message === "string" ? message : message?.message;
})(errorUtil || (errorUtil = {}));

// node_modules/zod/v3/types.js
var ParseInputLazyPath = class {
  constructor(parent, value, path, key) {
    this._cachedPath = [];
    this.parent = parent;
    this.data = value;
    this._path = path;
    this._key = key;
  }
  get path() {
    if (!this._cachedPath.length) {
      if (Array.isArray(this._key)) {
        this._cachedPath.push(...this._path, ...this._key);
      } else {
        this._cachedPath.push(...this._path, this._key);
      }
    }
    return this._cachedPath;
  }
};
var handleResult = (ctx, result) => {
  if (isValid(result)) {
    return { success: true, data: result.value };
  } else {
    if (!ctx.common.issues.length) {
      throw new Error("Validation failed but no issues detected.");
    }
    return {
      success: false,
      get error() {
        if (this._error)
          return this._error;
        const error = new ZodError(ctx.common.issues);
        this._error = error;
        return this._error;
      }
    };
  }
};
function processCreateParams(params) {
  if (!params)
    return {};
  const { errorMap: errorMap2, invalid_type_error, required_error, description } = params;
  if (errorMap2 && (invalid_type_error || required_error)) {
    throw new Error(`Can't use "invalid_type_error" or "required_error" in conjunction with custom error map.`);
  }
  if (errorMap2)
    return { errorMap: errorMap2, description };
  const customMap = (iss, ctx) => {
    const { message } = params;
    if (iss.code === "invalid_enum_value") {
      return { message: message ?? ctx.defaultError };
    }
    if (typeof ctx.data === "undefined") {
      return { message: message ?? required_error ?? ctx.defaultError };
    }
    if (iss.code !== "invalid_type")
      return { message: ctx.defaultError };
    return { message: message ?? invalid_type_error ?? ctx.defaultError };
  };
  return { errorMap: customMap, description };
}
var ZodType = class {
  get description() {
    return this._def.description;
  }
  _getType(input) {
    return getParsedType(input.data);
  }
  _getOrReturnCtx(input, ctx) {
    return ctx || {
      common: input.parent.common,
      data: input.data,
      parsedType: getParsedType(input.data),
      schemaErrorMap: this._def.errorMap,
      path: input.path,
      parent: input.parent
    };
  }
  _processInputParams(input) {
    return {
      status: new ParseStatus(),
      ctx: {
        common: input.parent.common,
        data: input.data,
        parsedType: getParsedType(input.data),
        schemaErrorMap: this._def.errorMap,
        path: input.path,
        parent: input.parent
      }
    };
  }
  _parseSync(input) {
    const result = this._parse(input);
    if (isAsync(result)) {
      throw new Error("Synchronous parse encountered promise.");
    }
    return result;
  }
  _parseAsync(input) {
    const result = this._parse(input);
    return Promise.resolve(result);
  }
  parse(data, params) {
    const result = this.safeParse(data, params);
    if (result.success)
      return result.data;
    throw result.error;
  }
  safeParse(data, params) {
    const ctx = {
      common: {
        issues: [],
        async: params?.async ?? false,
        contextualErrorMap: params?.errorMap
      },
      path: params?.path || [],
      schemaErrorMap: this._def.errorMap,
      parent: null,
      data,
      parsedType: getParsedType(data)
    };
    const result = this._parseSync({ data, path: ctx.path, parent: ctx });
    return handleResult(ctx, result);
  }
  "~validate"(data) {
    const ctx = {
      common: {
        issues: [],
        async: !!this["~standard"].async
      },
      path: [],
      schemaErrorMap: this._def.errorMap,
      parent: null,
      data,
      parsedType: getParsedType(data)
    };
    if (!this["~standard"].async) {
      try {
        const result = this._parseSync({ data, path: [], parent: ctx });
        return isValid(result) ? {
          value: result.value
        } : {
          issues: ctx.common.issues
        };
      } catch (err) {
        if (err?.message?.toLowerCase()?.includes("encountered")) {
          this["~standard"].async = true;
        }
        ctx.common = {
          issues: [],
          async: true
        };
      }
    }
    return this._parseAsync({ data, path: [], parent: ctx }).then((result) => isValid(result) ? {
      value: result.value
    } : {
      issues: ctx.common.issues
    });
  }
  async parseAsync(data, params) {
    const result = await this.safeParseAsync(data, params);
    if (result.success)
      return result.data;
    throw result.error;
  }
  async safeParseAsync(data, params) {
    const ctx = {
      common: {
        issues: [],
        contextualErrorMap: params?.errorMap,
        async: true
      },
      path: params?.path || [],
      schemaErrorMap: this._def.errorMap,
      parent: null,
      data,
      parsedType: getParsedType(data)
    };
    const maybeAsyncResult = this._parse({ data, path: ctx.path, parent: ctx });
    const result = await (isAsync(maybeAsyncResult) ? maybeAsyncResult : Promise.resolve(maybeAsyncResult));
    return handleResult(ctx, result);
  }
  refine(check2, message) {
    const getIssueProperties = (val) => {
      if (typeof message === "string" || typeof message === "undefined") {
        return { message };
      } else if (typeof message === "function") {
        return message(val);
      } else {
        return message;
      }
    };
    return this._refinement((val, ctx) => {
      const result = check2(val);
      const setError = () => ctx.addIssue({
        code: ZodIssueCode.custom,
        ...getIssueProperties(val)
      });
      if (typeof Promise !== "undefined" && result instanceof Promise) {
        return result.then((data) => {
          if (!data) {
            setError();
            return false;
          } else {
            return true;
          }
        });
      }
      if (!result) {
        setError();
        return false;
      } else {
        return true;
      }
    });
  }
  refinement(check2, refinementData) {
    return this._refinement((val, ctx) => {
      if (!check2(val)) {
        ctx.addIssue(typeof refinementData === "function" ? refinementData(val, ctx) : refinementData);
        return false;
      } else {
        return true;
      }
    });
  }
  _refinement(refinement) {
    return new ZodEffects({
      schema: this,
      typeName: ZodFirstPartyTypeKind.ZodEffects,
      effect: { type: "refinement", refinement }
    });
  }
  superRefine(refinement) {
    return this._refinement(refinement);
  }
  constructor(def) {
    this.spa = this.safeParseAsync;
    this._def = def;
    this.parse = this.parse.bind(this);
    this.safeParse = this.safeParse.bind(this);
    this.parseAsync = this.parseAsync.bind(this);
    this.safeParseAsync = this.safeParseAsync.bind(this);
    this.spa = this.spa.bind(this);
    this.refine = this.refine.bind(this);
    this.refinement = this.refinement.bind(this);
    this.superRefine = this.superRefine.bind(this);
    this.optional = this.optional.bind(this);
    this.nullable = this.nullable.bind(this);
    this.nullish = this.nullish.bind(this);
    this.array = this.array.bind(this);
    this.promise = this.promise.bind(this);
    this.or = this.or.bind(this);
    this.and = this.and.bind(this);
    this.transform = this.transform.bind(this);
    this.brand = this.brand.bind(this);
    this.default = this.default.bind(this);
    this.catch = this.catch.bind(this);
    this.describe = this.describe.bind(this);
    this.pipe = this.pipe.bind(this);
    this.readonly = this.readonly.bind(this);
    this.isNullable = this.isNullable.bind(this);
    this.isOptional = this.isOptional.bind(this);
    this["~standard"] = {
      version: 1,
      vendor: "zod",
      validate: (data) => this["~validate"](data)
    };
  }
  optional() {
    return ZodOptional.create(this, this._def);
  }
  nullable() {
    return ZodNullable.create(this, this._def);
  }
  nullish() {
    return this.nullable().optional();
  }
  array() {
    return ZodArray.create(this);
  }
  promise() {
    return ZodPromise.create(this, this._def);
  }
  or(option) {
    return ZodUnion.create([this, option], this._def);
  }
  and(incoming) {
    return ZodIntersection.create(this, incoming, this._def);
  }
  transform(transform) {
    return new ZodEffects({
      ...processCreateParams(this._def),
      schema: this,
      typeName: ZodFirstPartyTypeKind.ZodEffects,
      effect: { type: "transform", transform }
    });
  }
  default(def) {
    const defaultValueFunc = typeof def === "function" ? def : () => def;
    return new ZodDefault({
      ...processCreateParams(this._def),
      innerType: this,
      defaultValue: defaultValueFunc,
      typeName: ZodFirstPartyTypeKind.ZodDefault
    });
  }
  brand() {
    return new ZodBranded({
      typeName: ZodFirstPartyTypeKind.ZodBranded,
      type: this,
      ...processCreateParams(this._def)
    });
  }
  catch(def) {
    const catchValueFunc = typeof def === "function" ? def : () => def;
    return new ZodCatch({
      ...processCreateParams(this._def),
      innerType: this,
      catchValue: catchValueFunc,
      typeName: ZodFirstPartyTypeKind.ZodCatch
    });
  }
  describe(description) {
    const This = this.constructor;
    return new This({
      ...this._def,
      description
    });
  }
  pipe(target) {
    return ZodPipeline.create(this, target);
  }
  readonly() {
    return ZodReadonly.create(this);
  }
  isOptional() {
    return this.safeParse(void 0).success;
  }
  isNullable() {
    return this.safeParse(null).success;
  }
};
var cuidRegex = /^c[^\s-]{8,}$/i;
var cuid2Regex = /^[0-9a-z]+$/;
var ulidRegex = /^[0-9A-HJKMNP-TV-Z]{26}$/i;
var uuidRegex = /^[0-9a-fA-F]{8}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{12}$/i;
var nanoidRegex = /^[a-z0-9_-]{21}$/i;
var jwtRegex = /^[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]*$/;
var durationRegex = /^[-+]?P(?!$)(?:(?:[-+]?\d+Y)|(?:[-+]?\d+[.,]\d+Y$))?(?:(?:[-+]?\d+M)|(?:[-+]?\d+[.,]\d+M$))?(?:(?:[-+]?\d+W)|(?:[-+]?\d+[.,]\d+W$))?(?:(?:[-+]?\d+D)|(?:[-+]?\d+[.,]\d+D$))?(?:T(?=[\d+-])(?:(?:[-+]?\d+H)|(?:[-+]?\d+[.,]\d+H$))?(?:(?:[-+]?\d+M)|(?:[-+]?\d+[.,]\d+M$))?(?:[-+]?\d+(?:[.,]\d+)?S)?)??$/;
var emailRegex = /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-\.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$/i;
var _emojiRegex = `^(\\p{Extended_Pictographic}|\\p{Emoji_Component})+$`;
var emojiRegex;
var ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
var ipv4CidrRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/(3[0-2]|[12]?[0-9])$/;
var ipv6Regex = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$/;
var ipv6CidrRegex = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
var base64Regex = /^([0-9a-zA-Z+/]{4})*(([0-9a-zA-Z+/]{2}==)|([0-9a-zA-Z+/]{3}=))?$/;
var base64urlRegex = /^([0-9a-zA-Z-_]{4})*(([0-9a-zA-Z-_]{2}(==)?)|([0-9a-zA-Z-_]{3}(=)?))?$/;
var dateRegexSource = `((\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-((0[13578]|1[02])-(0[1-9]|[12]\\d|3[01])|(0[469]|11)-(0[1-9]|[12]\\d|30)|(02)-(0[1-9]|1\\d|2[0-8])))`;
var dateRegex = new RegExp(`^${dateRegexSource}$`);
function timeRegexSource(args) {
  let secondsRegexSource = `[0-5]\\d`;
  if (args.precision) {
    secondsRegexSource = `${secondsRegexSource}\\.\\d{${args.precision}}`;
  } else if (args.precision == null) {
    secondsRegexSource = `${secondsRegexSource}(\\.\\d+)?`;
  }
  const secondsQuantifier = args.precision ? "+" : "?";
  return `([01]\\d|2[0-3]):[0-5]\\d(:${secondsRegexSource})${secondsQuantifier}`;
}
function timeRegex(args) {
  return new RegExp(`^${timeRegexSource(args)}$`);
}
function datetimeRegex(args) {
  let regex = `${dateRegexSource}T${timeRegexSource(args)}`;
  const opts = [];
  opts.push(args.local ? `Z?` : `Z`);
  if (args.offset)
    opts.push(`([+-]\\d{2}:?\\d{2})`);
  regex = `${regex}(${opts.join("|")})`;
  return new RegExp(`^${regex}$`);
}
function isValidIP(ip, version) {
  if ((version === "v4" || !version) && ipv4Regex.test(ip)) {
    return true;
  }
  if ((version === "v6" || !version) && ipv6Regex.test(ip)) {
    return true;
  }
  return false;
}
function isValidJWT(jwt, alg) {
  if (!jwtRegex.test(jwt))
    return false;
  try {
    const [header] = jwt.split(".");
    if (!header)
      return false;
    const base64 = header.replace(/-/g, "+").replace(/_/g, "/").padEnd(header.length + (4 - header.length % 4) % 4, "=");
    const decoded = JSON.parse(atob(base64));
    if (typeof decoded !== "object" || decoded === null)
      return false;
    if ("typ" in decoded && decoded?.typ !== "JWT")
      return false;
    if (!decoded.alg)
      return false;
    if (alg && decoded.alg !== alg)
      return false;
    return true;
  } catch {
    return false;
  }
}
function isValidCidr(ip, version) {
  if ((version === "v4" || !version) && ipv4CidrRegex.test(ip)) {
    return true;
  }
  if ((version === "v6" || !version) && ipv6CidrRegex.test(ip)) {
    return true;
  }
  return false;
}
var ZodString = class _ZodString extends ZodType {
  _parse(input) {
    if (this._def.coerce) {
      input.data = String(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.string) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.string,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    const status = new ParseStatus();
    let ctx = void 0;
    for (const check2 of this._def.checks) {
      if (check2.kind === "min") {
        if (input.data.length < check2.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            minimum: check2.value,
            type: "string",
            inclusive: true,
            exact: false,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "max") {
        if (input.data.length > check2.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            maximum: check2.value,
            type: "string",
            inclusive: true,
            exact: false,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "length") {
        const tooBig = input.data.length > check2.value;
        const tooSmall = input.data.length < check2.value;
        if (tooBig || tooSmall) {
          ctx = this._getOrReturnCtx(input, ctx);
          if (tooBig) {
            addIssueToContext(ctx, {
              code: ZodIssueCode.too_big,
              maximum: check2.value,
              type: "string",
              inclusive: true,
              exact: true,
              message: check2.message
            });
          } else if (tooSmall) {
            addIssueToContext(ctx, {
              code: ZodIssueCode.too_small,
              minimum: check2.value,
              type: "string",
              inclusive: true,
              exact: true,
              message: check2.message
            });
          }
          status.dirty();
        }
      } else if (check2.kind === "email") {
        if (!emailRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "email",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "emoji") {
        if (!emojiRegex) {
          emojiRegex = new RegExp(_emojiRegex, "u");
        }
        if (!emojiRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "emoji",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "uuid") {
        if (!uuidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "uuid",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "nanoid") {
        if (!nanoidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "nanoid",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "cuid") {
        if (!cuidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "cuid",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "cuid2") {
        if (!cuid2Regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "cuid2",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "ulid") {
        if (!ulidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "ulid",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "url") {
        try {
          new URL(input.data);
        } catch {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "url",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "regex") {
        check2.regex.lastIndex = 0;
        const testResult = check2.regex.test(input.data);
        if (!testResult) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "regex",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "trim") {
        input.data = input.data.trim();
      } else if (check2.kind === "includes") {
        if (!input.data.includes(check2.value, check2.position)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: { includes: check2.value, position: check2.position },
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "toLowerCase") {
        input.data = input.data.toLowerCase();
      } else if (check2.kind === "toUpperCase") {
        input.data = input.data.toUpperCase();
      } else if (check2.kind === "startsWith") {
        if (!input.data.startsWith(check2.value)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: { startsWith: check2.value },
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "endsWith") {
        if (!input.data.endsWith(check2.value)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: { endsWith: check2.value },
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "datetime") {
        const regex = datetimeRegex(check2);
        if (!regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: "datetime",
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "date") {
        const regex = dateRegex;
        if (!regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: "date",
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "time") {
        const regex = timeRegex(check2);
        if (!regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: "time",
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "duration") {
        if (!durationRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "duration",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "ip") {
        if (!isValidIP(input.data, check2.version)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "ip",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "jwt") {
        if (!isValidJWT(input.data, check2.alg)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "jwt",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "cidr") {
        if (!isValidCidr(input.data, check2.version)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "cidr",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "base64") {
        if (!base64Regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "base64",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "base64url") {
        if (!base64urlRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "base64url",
            code: ZodIssueCode.invalid_string,
            message: check2.message
          });
          status.dirty();
        }
      } else {
        util.assertNever(check2);
      }
    }
    return { status: status.value, value: input.data };
  }
  _regex(regex, validation, message) {
    return this.refinement((data) => regex.test(data), {
      validation,
      code: ZodIssueCode.invalid_string,
      ...errorUtil.errToObj(message)
    });
  }
  _addCheck(check2) {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, check2]
    });
  }
  email(message) {
    return this._addCheck({ kind: "email", ...errorUtil.errToObj(message) });
  }
  url(message) {
    return this._addCheck({ kind: "url", ...errorUtil.errToObj(message) });
  }
  emoji(message) {
    return this._addCheck({ kind: "emoji", ...errorUtil.errToObj(message) });
  }
  uuid(message) {
    return this._addCheck({ kind: "uuid", ...errorUtil.errToObj(message) });
  }
  nanoid(message) {
    return this._addCheck({ kind: "nanoid", ...errorUtil.errToObj(message) });
  }
  cuid(message) {
    return this._addCheck({ kind: "cuid", ...errorUtil.errToObj(message) });
  }
  cuid2(message) {
    return this._addCheck({ kind: "cuid2", ...errorUtil.errToObj(message) });
  }
  ulid(message) {
    return this._addCheck({ kind: "ulid", ...errorUtil.errToObj(message) });
  }
  base64(message) {
    return this._addCheck({ kind: "base64", ...errorUtil.errToObj(message) });
  }
  base64url(message) {
    return this._addCheck({
      kind: "base64url",
      ...errorUtil.errToObj(message)
    });
  }
  jwt(options) {
    return this._addCheck({ kind: "jwt", ...errorUtil.errToObj(options) });
  }
  ip(options) {
    return this._addCheck({ kind: "ip", ...errorUtil.errToObj(options) });
  }
  cidr(options) {
    return this._addCheck({ kind: "cidr", ...errorUtil.errToObj(options) });
  }
  datetime(options) {
    if (typeof options === "string") {
      return this._addCheck({
        kind: "datetime",
        precision: null,
        offset: false,
        local: false,
        message: options
      });
    }
    return this._addCheck({
      kind: "datetime",
      precision: typeof options?.precision === "undefined" ? null : options?.precision,
      offset: options?.offset ?? false,
      local: options?.local ?? false,
      ...errorUtil.errToObj(options?.message)
    });
  }
  date(message) {
    return this._addCheck({ kind: "date", message });
  }
  time(options) {
    if (typeof options === "string") {
      return this._addCheck({
        kind: "time",
        precision: null,
        message: options
      });
    }
    return this._addCheck({
      kind: "time",
      precision: typeof options?.precision === "undefined" ? null : options?.precision,
      ...errorUtil.errToObj(options?.message)
    });
  }
  duration(message) {
    return this._addCheck({ kind: "duration", ...errorUtil.errToObj(message) });
  }
  regex(regex, message) {
    return this._addCheck({
      kind: "regex",
      regex,
      ...errorUtil.errToObj(message)
    });
  }
  includes(value, options) {
    return this._addCheck({
      kind: "includes",
      value,
      position: options?.position,
      ...errorUtil.errToObj(options?.message)
    });
  }
  startsWith(value, message) {
    return this._addCheck({
      kind: "startsWith",
      value,
      ...errorUtil.errToObj(message)
    });
  }
  endsWith(value, message) {
    return this._addCheck({
      kind: "endsWith",
      value,
      ...errorUtil.errToObj(message)
    });
  }
  min(minLength, message) {
    return this._addCheck({
      kind: "min",
      value: minLength,
      ...errorUtil.errToObj(message)
    });
  }
  max(maxLength, message) {
    return this._addCheck({
      kind: "max",
      value: maxLength,
      ...errorUtil.errToObj(message)
    });
  }
  length(len, message) {
    return this._addCheck({
      kind: "length",
      value: len,
      ...errorUtil.errToObj(message)
    });
  }
  /**
   * Equivalent to `.min(1)`
   */
  nonempty(message) {
    return this.min(1, errorUtil.errToObj(message));
  }
  trim() {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, { kind: "trim" }]
    });
  }
  toLowerCase() {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, { kind: "toLowerCase" }]
    });
  }
  toUpperCase() {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, { kind: "toUpperCase" }]
    });
  }
  get isDatetime() {
    return !!this._def.checks.find((ch) => ch.kind === "datetime");
  }
  get isDate() {
    return !!this._def.checks.find((ch) => ch.kind === "date");
  }
  get isTime() {
    return !!this._def.checks.find((ch) => ch.kind === "time");
  }
  get isDuration() {
    return !!this._def.checks.find((ch) => ch.kind === "duration");
  }
  get isEmail() {
    return !!this._def.checks.find((ch) => ch.kind === "email");
  }
  get isURL() {
    return !!this._def.checks.find((ch) => ch.kind === "url");
  }
  get isEmoji() {
    return !!this._def.checks.find((ch) => ch.kind === "emoji");
  }
  get isUUID() {
    return !!this._def.checks.find((ch) => ch.kind === "uuid");
  }
  get isNANOID() {
    return !!this._def.checks.find((ch) => ch.kind === "nanoid");
  }
  get isCUID() {
    return !!this._def.checks.find((ch) => ch.kind === "cuid");
  }
  get isCUID2() {
    return !!this._def.checks.find((ch) => ch.kind === "cuid2");
  }
  get isULID() {
    return !!this._def.checks.find((ch) => ch.kind === "ulid");
  }
  get isIP() {
    return !!this._def.checks.find((ch) => ch.kind === "ip");
  }
  get isCIDR() {
    return !!this._def.checks.find((ch) => ch.kind === "cidr");
  }
  get isBase64() {
    return !!this._def.checks.find((ch) => ch.kind === "base64");
  }
  get isBase64url() {
    return !!this._def.checks.find((ch) => ch.kind === "base64url");
  }
  get minLength() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min;
  }
  get maxLength() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max;
  }
};
ZodString.create = (params) => {
  return new ZodString({
    checks: [],
    typeName: ZodFirstPartyTypeKind.ZodString,
    coerce: params?.coerce ?? false,
    ...processCreateParams(params)
  });
};
function floatSafeRemainder(val, step) {
  const valDecCount = (val.toString().split(".")[1] || "").length;
  const stepDecCount = (step.toString().split(".")[1] || "").length;
  const decCount = valDecCount > stepDecCount ? valDecCount : stepDecCount;
  const valInt = Number.parseInt(val.toFixed(decCount).replace(".", ""));
  const stepInt = Number.parseInt(step.toFixed(decCount).replace(".", ""));
  return valInt % stepInt / 10 ** decCount;
}
var ZodNumber = class _ZodNumber extends ZodType {
  constructor() {
    super(...arguments);
    this.min = this.gte;
    this.max = this.lte;
    this.step = this.multipleOf;
  }
  _parse(input) {
    if (this._def.coerce) {
      input.data = Number(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.number) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.number,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    let ctx = void 0;
    const status = new ParseStatus();
    for (const check2 of this._def.checks) {
      if (check2.kind === "int") {
        if (!util.isInteger(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_type,
            expected: "integer",
            received: "float",
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "min") {
        const tooSmall = check2.inclusive ? input.data < check2.value : input.data <= check2.value;
        if (tooSmall) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            minimum: check2.value,
            type: "number",
            inclusive: check2.inclusive,
            exact: false,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "max") {
        const tooBig = check2.inclusive ? input.data > check2.value : input.data >= check2.value;
        if (tooBig) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            maximum: check2.value,
            type: "number",
            inclusive: check2.inclusive,
            exact: false,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "multipleOf") {
        if (floatSafeRemainder(input.data, check2.value) !== 0) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.not_multiple_of,
            multipleOf: check2.value,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "finite") {
        if (!Number.isFinite(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.not_finite,
            message: check2.message
          });
          status.dirty();
        }
      } else {
        util.assertNever(check2);
      }
    }
    return { status: status.value, value: input.data };
  }
  gte(value, message) {
    return this.setLimit("min", value, true, errorUtil.toString(message));
  }
  gt(value, message) {
    return this.setLimit("min", value, false, errorUtil.toString(message));
  }
  lte(value, message) {
    return this.setLimit("max", value, true, errorUtil.toString(message));
  }
  lt(value, message) {
    return this.setLimit("max", value, false, errorUtil.toString(message));
  }
  setLimit(kind, value, inclusive, message) {
    return new _ZodNumber({
      ...this._def,
      checks: [
        ...this._def.checks,
        {
          kind,
          value,
          inclusive,
          message: errorUtil.toString(message)
        }
      ]
    });
  }
  _addCheck(check2) {
    return new _ZodNumber({
      ...this._def,
      checks: [...this._def.checks, check2]
    });
  }
  int(message) {
    return this._addCheck({
      kind: "int",
      message: errorUtil.toString(message)
    });
  }
  positive(message) {
    return this._addCheck({
      kind: "min",
      value: 0,
      inclusive: false,
      message: errorUtil.toString(message)
    });
  }
  negative(message) {
    return this._addCheck({
      kind: "max",
      value: 0,
      inclusive: false,
      message: errorUtil.toString(message)
    });
  }
  nonpositive(message) {
    return this._addCheck({
      kind: "max",
      value: 0,
      inclusive: true,
      message: errorUtil.toString(message)
    });
  }
  nonnegative(message) {
    return this._addCheck({
      kind: "min",
      value: 0,
      inclusive: true,
      message: errorUtil.toString(message)
    });
  }
  multipleOf(value, message) {
    return this._addCheck({
      kind: "multipleOf",
      value,
      message: errorUtil.toString(message)
    });
  }
  finite(message) {
    return this._addCheck({
      kind: "finite",
      message: errorUtil.toString(message)
    });
  }
  safe(message) {
    return this._addCheck({
      kind: "min",
      inclusive: true,
      value: Number.MIN_SAFE_INTEGER,
      message: errorUtil.toString(message)
    })._addCheck({
      kind: "max",
      inclusive: true,
      value: Number.MAX_SAFE_INTEGER,
      message: errorUtil.toString(message)
    });
  }
  get minValue() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min;
  }
  get maxValue() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max;
  }
  get isInt() {
    return !!this._def.checks.find((ch) => ch.kind === "int" || ch.kind === "multipleOf" && util.isInteger(ch.value));
  }
  get isFinite() {
    let max = null;
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "finite" || ch.kind === "int" || ch.kind === "multipleOf") {
        return true;
      } else if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      } else if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return Number.isFinite(min) && Number.isFinite(max);
  }
};
ZodNumber.create = (params) => {
  return new ZodNumber({
    checks: [],
    typeName: ZodFirstPartyTypeKind.ZodNumber,
    coerce: params?.coerce || false,
    ...processCreateParams(params)
  });
};
var ZodBigInt = class _ZodBigInt extends ZodType {
  constructor() {
    super(...arguments);
    this.min = this.gte;
    this.max = this.lte;
  }
  _parse(input) {
    if (this._def.coerce) {
      try {
        input.data = BigInt(input.data);
      } catch {
        return this._getInvalidInput(input);
      }
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.bigint) {
      return this._getInvalidInput(input);
    }
    let ctx = void 0;
    const status = new ParseStatus();
    for (const check2 of this._def.checks) {
      if (check2.kind === "min") {
        const tooSmall = check2.inclusive ? input.data < check2.value : input.data <= check2.value;
        if (tooSmall) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            type: "bigint",
            minimum: check2.value,
            inclusive: check2.inclusive,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "max") {
        const tooBig = check2.inclusive ? input.data > check2.value : input.data >= check2.value;
        if (tooBig) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            type: "bigint",
            maximum: check2.value,
            inclusive: check2.inclusive,
            message: check2.message
          });
          status.dirty();
        }
      } else if (check2.kind === "multipleOf") {
        if (input.data % check2.value !== BigInt(0)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.not_multiple_of,
            multipleOf: check2.value,
            message: check2.message
          });
          status.dirty();
        }
      } else {
        util.assertNever(check2);
      }
    }
    return { status: status.value, value: input.data };
  }
  _getInvalidInput(input) {
    const ctx = this._getOrReturnCtx(input);
    addIssueToContext(ctx, {
      code: ZodIssueCode.invalid_type,
      expected: ZodParsedType.bigint,
      received: ctx.parsedType
    });
    return INVALID;
  }
  gte(value, message) {
    return this.setLimit("min", value, true, errorUtil.toString(message));
  }
  gt(value, message) {
    return this.setLimit("min", value, false, errorUtil.toString(message));
  }
  lte(value, message) {
    return this.setLimit("max", value, true, errorUtil.toString(message));
  }
  lt(value, message) {
    return this.setLimit("max", value, false, errorUtil.toString(message));
  }
  setLimit(kind, value, inclusive, message) {
    return new _ZodBigInt({
      ...this._def,
      checks: [
        ...this._def.checks,
        {
          kind,
          value,
          inclusive,
          message: errorUtil.toString(message)
        }
      ]
    });
  }
  _addCheck(check2) {
    return new _ZodBigInt({
      ...this._def,
      checks: [...this._def.checks, check2]
    });
  }
  positive(message) {
    return this._addCheck({
      kind: "min",
      value: BigInt(0),
      inclusive: false,
      message: errorUtil.toString(message)
    });
  }
  negative(message) {
    return this._addCheck({
      kind: "max",
      value: BigInt(0),
      inclusive: false,
      message: errorUtil.toString(message)
    });
  }
  nonpositive(message) {
    return this._addCheck({
      kind: "max",
      value: BigInt(0),
      inclusive: true,
      message: errorUtil.toString(message)
    });
  }
  nonnegative(message) {
    return this._addCheck({
      kind: "min",
      value: BigInt(0),
      inclusive: true,
      message: errorUtil.toString(message)
    });
  }
  multipleOf(value, message) {
    return this._addCheck({
      kind: "multipleOf",
      value,
      message: errorUtil.toString(message)
    });
  }
  get minValue() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min;
  }
  get maxValue() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max;
  }
};
ZodBigInt.create = (params) => {
  return new ZodBigInt({
    checks: [],
    typeName: ZodFirstPartyTypeKind.ZodBigInt,
    coerce: params?.coerce ?? false,
    ...processCreateParams(params)
  });
};
var ZodBoolean = class extends ZodType {
  _parse(input) {
    if (this._def.coerce) {
      input.data = Boolean(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.boolean) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.boolean,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodBoolean.create = (params) => {
  return new ZodBoolean({
    typeName: ZodFirstPartyTypeKind.ZodBoolean,
    coerce: params?.coerce || false,
    ...processCreateParams(params)
  });
};
var ZodDate = class _ZodDate extends ZodType {
  _parse(input) {
    if (this._def.coerce) {
      input.data = new Date(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.date) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.date,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    if (Number.isNaN(input.data.getTime())) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_date
      });
      return INVALID;
    }
    const status = new ParseStatus();
    let ctx = void 0;
    for (const check2 of this._def.checks) {
      if (check2.kind === "min") {
        if (input.data.getTime() < check2.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            message: check2.message,
            inclusive: true,
            exact: false,
            minimum: check2.value,
            type: "date"
          });
          status.dirty();
        }
      } else if (check2.kind === "max") {
        if (input.data.getTime() > check2.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            message: check2.message,
            inclusive: true,
            exact: false,
            maximum: check2.value,
            type: "date"
          });
          status.dirty();
        }
      } else {
        util.assertNever(check2);
      }
    }
    return {
      status: status.value,
      value: new Date(input.data.getTime())
    };
  }
  _addCheck(check2) {
    return new _ZodDate({
      ...this._def,
      checks: [...this._def.checks, check2]
    });
  }
  min(minDate, message) {
    return this._addCheck({
      kind: "min",
      value: minDate.getTime(),
      message: errorUtil.toString(message)
    });
  }
  max(maxDate, message) {
    return this._addCheck({
      kind: "max",
      value: maxDate.getTime(),
      message: errorUtil.toString(message)
    });
  }
  get minDate() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min != null ? new Date(min) : null;
  }
  get maxDate() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max != null ? new Date(max) : null;
  }
};
ZodDate.create = (params) => {
  return new ZodDate({
    checks: [],
    coerce: params?.coerce || false,
    typeName: ZodFirstPartyTypeKind.ZodDate,
    ...processCreateParams(params)
  });
};
var ZodSymbol = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.symbol) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.symbol,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodSymbol.create = (params) => {
  return new ZodSymbol({
    typeName: ZodFirstPartyTypeKind.ZodSymbol,
    ...processCreateParams(params)
  });
};
var ZodUndefined = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.undefined) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.undefined,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodUndefined.create = (params) => {
  return new ZodUndefined({
    typeName: ZodFirstPartyTypeKind.ZodUndefined,
    ...processCreateParams(params)
  });
};
var ZodNull = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.null) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.null,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodNull.create = (params) => {
  return new ZodNull({
    typeName: ZodFirstPartyTypeKind.ZodNull,
    ...processCreateParams(params)
  });
};
var ZodAny = class extends ZodType {
  constructor() {
    super(...arguments);
    this._any = true;
  }
  _parse(input) {
    return OK(input.data);
  }
};
ZodAny.create = (params) => {
  return new ZodAny({
    typeName: ZodFirstPartyTypeKind.ZodAny,
    ...processCreateParams(params)
  });
};
var ZodUnknown = class extends ZodType {
  constructor() {
    super(...arguments);
    this._unknown = true;
  }
  _parse(input) {
    return OK(input.data);
  }
};
ZodUnknown.create = (params) => {
  return new ZodUnknown({
    typeName: ZodFirstPartyTypeKind.ZodUnknown,
    ...processCreateParams(params)
  });
};
var ZodNever = class extends ZodType {
  _parse(input) {
    const ctx = this._getOrReturnCtx(input);
    addIssueToContext(ctx, {
      code: ZodIssueCode.invalid_type,
      expected: ZodParsedType.never,
      received: ctx.parsedType
    });
    return INVALID;
  }
};
ZodNever.create = (params) => {
  return new ZodNever({
    typeName: ZodFirstPartyTypeKind.ZodNever,
    ...processCreateParams(params)
  });
};
var ZodVoid = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.undefined) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.void,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodVoid.create = (params) => {
  return new ZodVoid({
    typeName: ZodFirstPartyTypeKind.ZodVoid,
    ...processCreateParams(params)
  });
};
var ZodArray = class _ZodArray extends ZodType {
  _parse(input) {
    const { ctx, status } = this._processInputParams(input);
    const def = this._def;
    if (ctx.parsedType !== ZodParsedType.array) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.array,
        received: ctx.parsedType
      });
      return INVALID;
    }
    if (def.exactLength !== null) {
      const tooBig = ctx.data.length > def.exactLength.value;
      const tooSmall = ctx.data.length < def.exactLength.value;
      if (tooBig || tooSmall) {
        addIssueToContext(ctx, {
          code: tooBig ? ZodIssueCode.too_big : ZodIssueCode.too_small,
          minimum: tooSmall ? def.exactLength.value : void 0,
          maximum: tooBig ? def.exactLength.value : void 0,
          type: "array",
          inclusive: true,
          exact: true,
          message: def.exactLength.message
        });
        status.dirty();
      }
    }
    if (def.minLength !== null) {
      if (ctx.data.length < def.minLength.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_small,
          minimum: def.minLength.value,
          type: "array",
          inclusive: true,
          exact: false,
          message: def.minLength.message
        });
        status.dirty();
      }
    }
    if (def.maxLength !== null) {
      if (ctx.data.length > def.maxLength.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_big,
          maximum: def.maxLength.value,
          type: "array",
          inclusive: true,
          exact: false,
          message: def.maxLength.message
        });
        status.dirty();
      }
    }
    if (ctx.common.async) {
      return Promise.all([...ctx.data].map((item, i) => {
        return def.type._parseAsync(new ParseInputLazyPath(ctx, item, ctx.path, i));
      })).then((result2) => {
        return ParseStatus.mergeArray(status, result2);
      });
    }
    const result = [...ctx.data].map((item, i) => {
      return def.type._parseSync(new ParseInputLazyPath(ctx, item, ctx.path, i));
    });
    return ParseStatus.mergeArray(status, result);
  }
  get element() {
    return this._def.type;
  }
  min(minLength, message) {
    return new _ZodArray({
      ...this._def,
      minLength: { value: minLength, message: errorUtil.toString(message) }
    });
  }
  max(maxLength, message) {
    return new _ZodArray({
      ...this._def,
      maxLength: { value: maxLength, message: errorUtil.toString(message) }
    });
  }
  length(len, message) {
    return new _ZodArray({
      ...this._def,
      exactLength: { value: len, message: errorUtil.toString(message) }
    });
  }
  nonempty(message) {
    return this.min(1, message);
  }
};
ZodArray.create = (schema2, params) => {
  return new ZodArray({
    type: schema2,
    minLength: null,
    maxLength: null,
    exactLength: null,
    typeName: ZodFirstPartyTypeKind.ZodArray,
    ...processCreateParams(params)
  });
};
function deepPartialify(schema2) {
  if (schema2 instanceof ZodObject) {
    const newShape = {};
    for (const key in schema2.shape) {
      const fieldSchema = schema2.shape[key];
      newShape[key] = ZodOptional.create(deepPartialify(fieldSchema));
    }
    return new ZodObject({
      ...schema2._def,
      shape: () => newShape
    });
  } else if (schema2 instanceof ZodArray) {
    return new ZodArray({
      ...schema2._def,
      type: deepPartialify(schema2.element)
    });
  } else if (schema2 instanceof ZodOptional) {
    return ZodOptional.create(deepPartialify(schema2.unwrap()));
  } else if (schema2 instanceof ZodNullable) {
    return ZodNullable.create(deepPartialify(schema2.unwrap()));
  } else if (schema2 instanceof ZodTuple) {
    return ZodTuple.create(schema2.items.map((item) => deepPartialify(item)));
  } else {
    return schema2;
  }
}
var ZodObject = class _ZodObject extends ZodType {
  constructor() {
    super(...arguments);
    this._cached = null;
    this.nonstrict = this.passthrough;
    this.augment = this.extend;
  }
  _getCached() {
    if (this._cached !== null)
      return this._cached;
    const shape = this._def.shape();
    const keys = util.objectKeys(shape);
    this._cached = { shape, keys };
    return this._cached;
  }
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.object) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.object,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    const { status, ctx } = this._processInputParams(input);
    const { shape, keys: shapeKeys } = this._getCached();
    const extraKeys = [];
    if (!(this._def.catchall instanceof ZodNever && this._def.unknownKeys === "strip")) {
      for (const key in ctx.data) {
        if (!shapeKeys.includes(key)) {
          extraKeys.push(key);
        }
      }
    }
    const pairs = [];
    for (const key of shapeKeys) {
      const keyValidator = shape[key];
      const value = ctx.data[key];
      pairs.push({
        key: { status: "valid", value: key },
        value: keyValidator._parse(new ParseInputLazyPath(ctx, value, ctx.path, key)),
        alwaysSet: key in ctx.data
      });
    }
    if (this._def.catchall instanceof ZodNever) {
      const unknownKeys = this._def.unknownKeys;
      if (unknownKeys === "passthrough") {
        for (const key of extraKeys) {
          pairs.push({
            key: { status: "valid", value: key },
            value: { status: "valid", value: ctx.data[key] }
          });
        }
      } else if (unknownKeys === "strict") {
        if (extraKeys.length > 0) {
          addIssueToContext(ctx, {
            code: ZodIssueCode.unrecognized_keys,
            keys: extraKeys
          });
          status.dirty();
        }
      } else if (unknownKeys === "strip") {
      } else {
        throw new Error(`Internal ZodObject error: invalid unknownKeys value.`);
      }
    } else {
      const catchall = this._def.catchall;
      for (const key of extraKeys) {
        const value = ctx.data[key];
        pairs.push({
          key: { status: "valid", value: key },
          value: catchall._parse(
            new ParseInputLazyPath(ctx, value, ctx.path, key)
            //, ctx.child(key), value, getParsedType(value)
          ),
          alwaysSet: key in ctx.data
        });
      }
    }
    if (ctx.common.async) {
      return Promise.resolve().then(async () => {
        const syncPairs = [];
        for (const pair of pairs) {
          const key = await pair.key;
          const value = await pair.value;
          syncPairs.push({
            key,
            value,
            alwaysSet: pair.alwaysSet
          });
        }
        return syncPairs;
      }).then((syncPairs) => {
        return ParseStatus.mergeObjectSync(status, syncPairs);
      });
    } else {
      return ParseStatus.mergeObjectSync(status, pairs);
    }
  }
  get shape() {
    return this._def.shape();
  }
  strict(message) {
    errorUtil.errToObj;
    return new _ZodObject({
      ...this._def,
      unknownKeys: "strict",
      ...message !== void 0 ? {
        errorMap: (issue, ctx) => {
          const defaultError = this._def.errorMap?.(issue, ctx).message ?? ctx.defaultError;
          if (issue.code === "unrecognized_keys")
            return {
              message: errorUtil.errToObj(message).message ?? defaultError
            };
          return {
            message: defaultError
          };
        }
      } : {}
    });
  }
  strip() {
    return new _ZodObject({
      ...this._def,
      unknownKeys: "strip"
    });
  }
  passthrough() {
    return new _ZodObject({
      ...this._def,
      unknownKeys: "passthrough"
    });
  }
  // const AugmentFactory =
  //   <Def extends ZodObjectDef>(def: Def) =>
  //   <Augmentation extends ZodRawShape>(
  //     augmentation: Augmentation
  //   ): ZodObject<
  //     extendShape<ReturnType<Def["shape"]>, Augmentation>,
  //     Def["unknownKeys"],
  //     Def["catchall"]
  //   > => {
  //     return new ZodObject({
  //       ...def,
  //       shape: () => ({
  //         ...def.shape(),
  //         ...augmentation,
  //       }),
  //     }) as any;
  //   };
  extend(augmentation) {
    return new _ZodObject({
      ...this._def,
      shape: () => ({
        ...this._def.shape(),
        ...augmentation
      })
    });
  }
  /**
   * Prior to zod@1.0.12 there was a bug in the
   * inferred type of merged objects. Please
   * upgrade if you are experiencing issues.
   */
  merge(merging) {
    const merged = new _ZodObject({
      unknownKeys: merging._def.unknownKeys,
      catchall: merging._def.catchall,
      shape: () => ({
        ...this._def.shape(),
        ...merging._def.shape()
      }),
      typeName: ZodFirstPartyTypeKind.ZodObject
    });
    return merged;
  }
  // merge<
  //   Incoming extends AnyZodObject,
  //   Augmentation extends Incoming["shape"],
  //   NewOutput extends {
  //     [k in keyof Augmentation | keyof Output]: k extends keyof Augmentation
  //       ? Augmentation[k]["_output"]
  //       : k extends keyof Output
  //       ? Output[k]
  //       : never;
  //   },
  //   NewInput extends {
  //     [k in keyof Augmentation | keyof Input]: k extends keyof Augmentation
  //       ? Augmentation[k]["_input"]
  //       : k extends keyof Input
  //       ? Input[k]
  //       : never;
  //   }
  // >(
  //   merging: Incoming
  // ): ZodObject<
  //   extendShape<T, ReturnType<Incoming["_def"]["shape"]>>,
  //   Incoming["_def"]["unknownKeys"],
  //   Incoming["_def"]["catchall"],
  //   NewOutput,
  //   NewInput
  // > {
  //   const merged: any = new ZodObject({
  //     unknownKeys: merging._def.unknownKeys,
  //     catchall: merging._def.catchall,
  //     shape: () =>
  //       objectUtil.mergeShapes(this._def.shape(), merging._def.shape()),
  //     typeName: ZodFirstPartyTypeKind.ZodObject,
  //   }) as any;
  //   return merged;
  // }
  setKey(key, schema2) {
    return this.augment({ [key]: schema2 });
  }
  // merge<Incoming extends AnyZodObject>(
  //   merging: Incoming
  // ): //ZodObject<T & Incoming["_shape"], UnknownKeys, Catchall> = (merging) => {
  // ZodObject<
  //   extendShape<T, ReturnType<Incoming["_def"]["shape"]>>,
  //   Incoming["_def"]["unknownKeys"],
  //   Incoming["_def"]["catchall"]
  // > {
  //   // const mergedShape = objectUtil.mergeShapes(
  //   //   this._def.shape(),
  //   //   merging._def.shape()
  //   // );
  //   const merged: any = new ZodObject({
  //     unknownKeys: merging._def.unknownKeys,
  //     catchall: merging._def.catchall,
  //     shape: () =>
  //       objectUtil.mergeShapes(this._def.shape(), merging._def.shape()),
  //     typeName: ZodFirstPartyTypeKind.ZodObject,
  //   }) as any;
  //   return merged;
  // }
  catchall(index) {
    return new _ZodObject({
      ...this._def,
      catchall: index
    });
  }
  pick(mask) {
    const shape = {};
    for (const key of util.objectKeys(mask)) {
      if (mask[key] && this.shape[key]) {
        shape[key] = this.shape[key];
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => shape
    });
  }
  omit(mask) {
    const shape = {};
    for (const key of util.objectKeys(this.shape)) {
      if (!mask[key]) {
        shape[key] = this.shape[key];
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => shape
    });
  }
  /**
   * @deprecated
   */
  deepPartial() {
    return deepPartialify(this);
  }
  partial(mask) {
    const newShape = {};
    for (const key of util.objectKeys(this.shape)) {
      const fieldSchema = this.shape[key];
      if (mask && !mask[key]) {
        newShape[key] = fieldSchema;
      } else {
        newShape[key] = fieldSchema.optional();
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => newShape
    });
  }
  required(mask) {
    const newShape = {};
    for (const key of util.objectKeys(this.shape)) {
      if (mask && !mask[key]) {
        newShape[key] = this.shape[key];
      } else {
        const fieldSchema = this.shape[key];
        let newField = fieldSchema;
        while (newField instanceof ZodOptional) {
          newField = newField._def.innerType;
        }
        newShape[key] = newField;
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => newShape
    });
  }
  keyof() {
    return createZodEnum(util.objectKeys(this.shape));
  }
};
ZodObject.create = (shape, params) => {
  return new ZodObject({
    shape: () => shape,
    unknownKeys: "strip",
    catchall: ZodNever.create(),
    typeName: ZodFirstPartyTypeKind.ZodObject,
    ...processCreateParams(params)
  });
};
ZodObject.strictCreate = (shape, params) => {
  return new ZodObject({
    shape: () => shape,
    unknownKeys: "strict",
    catchall: ZodNever.create(),
    typeName: ZodFirstPartyTypeKind.ZodObject,
    ...processCreateParams(params)
  });
};
ZodObject.lazycreate = (shape, params) => {
  return new ZodObject({
    shape,
    unknownKeys: "strip",
    catchall: ZodNever.create(),
    typeName: ZodFirstPartyTypeKind.ZodObject,
    ...processCreateParams(params)
  });
};
var ZodUnion = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const options = this._def.options;
    function handleResults(results) {
      for (const result of results) {
        if (result.result.status === "valid") {
          return result.result;
        }
      }
      for (const result of results) {
        if (result.result.status === "dirty") {
          ctx.common.issues.push(...result.ctx.common.issues);
          return result.result;
        }
      }
      const unionErrors = results.map((result) => new ZodError(result.ctx.common.issues));
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_union,
        unionErrors
      });
      return INVALID;
    }
    if (ctx.common.async) {
      return Promise.all(options.map(async (option) => {
        const childCtx = {
          ...ctx,
          common: {
            ...ctx.common,
            issues: []
          },
          parent: null
        };
        return {
          result: await option._parseAsync({
            data: ctx.data,
            path: ctx.path,
            parent: childCtx
          }),
          ctx: childCtx
        };
      })).then(handleResults);
    } else {
      let dirty = void 0;
      const issues = [];
      for (const option of options) {
        const childCtx = {
          ...ctx,
          common: {
            ...ctx.common,
            issues: []
          },
          parent: null
        };
        const result = option._parseSync({
          data: ctx.data,
          path: ctx.path,
          parent: childCtx
        });
        if (result.status === "valid") {
          return result;
        } else if (result.status === "dirty" && !dirty) {
          dirty = { result, ctx: childCtx };
        }
        if (childCtx.common.issues.length) {
          issues.push(childCtx.common.issues);
        }
      }
      if (dirty) {
        ctx.common.issues.push(...dirty.ctx.common.issues);
        return dirty.result;
      }
      const unionErrors = issues.map((issues2) => new ZodError(issues2));
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_union,
        unionErrors
      });
      return INVALID;
    }
  }
  get options() {
    return this._def.options;
  }
};
ZodUnion.create = (types, params) => {
  return new ZodUnion({
    options: types,
    typeName: ZodFirstPartyTypeKind.ZodUnion,
    ...processCreateParams(params)
  });
};
var getDiscriminator = (type) => {
  if (type instanceof ZodLazy) {
    return getDiscriminator(type.schema);
  } else if (type instanceof ZodEffects) {
    return getDiscriminator(type.innerType());
  } else if (type instanceof ZodLiteral) {
    return [type.value];
  } else if (type instanceof ZodEnum) {
    return type.options;
  } else if (type instanceof ZodNativeEnum) {
    return util.objectValues(type.enum);
  } else if (type instanceof ZodDefault) {
    return getDiscriminator(type._def.innerType);
  } else if (type instanceof ZodUndefined) {
    return [void 0];
  } else if (type instanceof ZodNull) {
    return [null];
  } else if (type instanceof ZodOptional) {
    return [void 0, ...getDiscriminator(type.unwrap())];
  } else if (type instanceof ZodNullable) {
    return [null, ...getDiscriminator(type.unwrap())];
  } else if (type instanceof ZodBranded) {
    return getDiscriminator(type.unwrap());
  } else if (type instanceof ZodReadonly) {
    return getDiscriminator(type.unwrap());
  } else if (type instanceof ZodCatch) {
    return getDiscriminator(type._def.innerType);
  } else {
    return [];
  }
};
var ZodDiscriminatedUnion = class _ZodDiscriminatedUnion extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.object) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.object,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const discriminator = this.discriminator;
    const discriminatorValue = ctx.data[discriminator];
    const option = this.optionsMap.get(discriminatorValue);
    if (!option) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_union_discriminator,
        options: Array.from(this.optionsMap.keys()),
        path: [discriminator]
      });
      return INVALID;
    }
    if (ctx.common.async) {
      return option._parseAsync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      });
    } else {
      return option._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      });
    }
  }
  get discriminator() {
    return this._def.discriminator;
  }
  get options() {
    return this._def.options;
  }
  get optionsMap() {
    return this._def.optionsMap;
  }
  /**
   * The constructor of the discriminated union schema. Its behaviour is very similar to that of the normal z.union() constructor.
   * However, it only allows a union of objects, all of which need to share a discriminator property. This property must
   * have a different value for each object in the union.
   * @param discriminator the name of the discriminator property
   * @param types an array of object schemas
   * @param params
   */
  static create(discriminator, options, params) {
    const optionsMap = /* @__PURE__ */ new Map();
    for (const type of options) {
      const discriminatorValues = getDiscriminator(type.shape[discriminator]);
      if (!discriminatorValues.length) {
        throw new Error(`A discriminator value for key \`${discriminator}\` could not be extracted from all schema options`);
      }
      for (const value of discriminatorValues) {
        if (optionsMap.has(value)) {
          throw new Error(`Discriminator property ${String(discriminator)} has duplicate value ${String(value)}`);
        }
        optionsMap.set(value, type);
      }
    }
    return new _ZodDiscriminatedUnion({
      typeName: ZodFirstPartyTypeKind.ZodDiscriminatedUnion,
      discriminator,
      options,
      optionsMap,
      ...processCreateParams(params)
    });
  }
};
function mergeValues(a, b) {
  const aType = getParsedType(a);
  const bType = getParsedType(b);
  if (a === b) {
    return { valid: true, data: a };
  } else if (aType === ZodParsedType.object && bType === ZodParsedType.object) {
    const bKeys = util.objectKeys(b);
    const sharedKeys = util.objectKeys(a).filter((key) => bKeys.indexOf(key) !== -1);
    const newObj = { ...a, ...b };
    for (const key of sharedKeys) {
      const sharedValue = mergeValues(a[key], b[key]);
      if (!sharedValue.valid) {
        return { valid: false };
      }
      newObj[key] = sharedValue.data;
    }
    return { valid: true, data: newObj };
  } else if (aType === ZodParsedType.array && bType === ZodParsedType.array) {
    if (a.length !== b.length) {
      return { valid: false };
    }
    const newArray = [];
    for (let index = 0; index < a.length; index++) {
      const itemA = a[index];
      const itemB = b[index];
      const sharedValue = mergeValues(itemA, itemB);
      if (!sharedValue.valid) {
        return { valid: false };
      }
      newArray.push(sharedValue.data);
    }
    return { valid: true, data: newArray };
  } else if (aType === ZodParsedType.date && bType === ZodParsedType.date && +a === +b) {
    return { valid: true, data: a };
  } else {
    return { valid: false };
  }
}
var ZodIntersection = class extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    const handleParsed = (parsedLeft, parsedRight) => {
      if (isAborted(parsedLeft) || isAborted(parsedRight)) {
        return INVALID;
      }
      const merged = mergeValues(parsedLeft.value, parsedRight.value);
      if (!merged.valid) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.invalid_intersection_types
        });
        return INVALID;
      }
      if (isDirty(parsedLeft) || isDirty(parsedRight)) {
        status.dirty();
      }
      return { status: status.value, value: merged.data };
    };
    if (ctx.common.async) {
      return Promise.all([
        this._def.left._parseAsync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        }),
        this._def.right._parseAsync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        })
      ]).then(([left, right]) => handleParsed(left, right));
    } else {
      return handleParsed(this._def.left._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      }), this._def.right._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      }));
    }
  }
};
ZodIntersection.create = (left, right, params) => {
  return new ZodIntersection({
    left,
    right,
    typeName: ZodFirstPartyTypeKind.ZodIntersection,
    ...processCreateParams(params)
  });
};
var ZodTuple = class _ZodTuple extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.array) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.array,
        received: ctx.parsedType
      });
      return INVALID;
    }
    if (ctx.data.length < this._def.items.length) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.too_small,
        minimum: this._def.items.length,
        inclusive: true,
        exact: false,
        type: "array"
      });
      return INVALID;
    }
    const rest = this._def.rest;
    if (!rest && ctx.data.length > this._def.items.length) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.too_big,
        maximum: this._def.items.length,
        inclusive: true,
        exact: false,
        type: "array"
      });
      status.dirty();
    }
    const items = [...ctx.data].map((item, itemIndex) => {
      const schema2 = this._def.items[itemIndex] || this._def.rest;
      if (!schema2)
        return null;
      return schema2._parse(new ParseInputLazyPath(ctx, item, ctx.path, itemIndex));
    }).filter((x) => !!x);
    if (ctx.common.async) {
      return Promise.all(items).then((results) => {
        return ParseStatus.mergeArray(status, results);
      });
    } else {
      return ParseStatus.mergeArray(status, items);
    }
  }
  get items() {
    return this._def.items;
  }
  rest(rest) {
    return new _ZodTuple({
      ...this._def,
      rest
    });
  }
};
ZodTuple.create = (schemas, params) => {
  if (!Array.isArray(schemas)) {
    throw new Error("You must pass an array of schemas to z.tuple([ ... ])");
  }
  return new ZodTuple({
    items: schemas,
    typeName: ZodFirstPartyTypeKind.ZodTuple,
    rest: null,
    ...processCreateParams(params)
  });
};
var ZodRecord = class _ZodRecord extends ZodType {
  get keySchema() {
    return this._def.keyType;
  }
  get valueSchema() {
    return this._def.valueType;
  }
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.object) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.object,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const pairs = [];
    const keyType = this._def.keyType;
    const valueType = this._def.valueType;
    for (const key in ctx.data) {
      pairs.push({
        key: keyType._parse(new ParseInputLazyPath(ctx, key, ctx.path, key)),
        value: valueType._parse(new ParseInputLazyPath(ctx, ctx.data[key], ctx.path, key)),
        alwaysSet: key in ctx.data
      });
    }
    if (ctx.common.async) {
      return ParseStatus.mergeObjectAsync(status, pairs);
    } else {
      return ParseStatus.mergeObjectSync(status, pairs);
    }
  }
  get element() {
    return this._def.valueType;
  }
  static create(first, second, third) {
    if (second instanceof ZodType) {
      return new _ZodRecord({
        keyType: first,
        valueType: second,
        typeName: ZodFirstPartyTypeKind.ZodRecord,
        ...processCreateParams(third)
      });
    }
    return new _ZodRecord({
      keyType: ZodString.create(),
      valueType: first,
      typeName: ZodFirstPartyTypeKind.ZodRecord,
      ...processCreateParams(second)
    });
  }
};
var ZodMap = class extends ZodType {
  get keySchema() {
    return this._def.keyType;
  }
  get valueSchema() {
    return this._def.valueType;
  }
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.map) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.map,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const keyType = this._def.keyType;
    const valueType = this._def.valueType;
    const pairs = [...ctx.data.entries()].map(([key, value], index) => {
      return {
        key: keyType._parse(new ParseInputLazyPath(ctx, key, ctx.path, [index, "key"])),
        value: valueType._parse(new ParseInputLazyPath(ctx, value, ctx.path, [index, "value"]))
      };
    });
    if (ctx.common.async) {
      const finalMap = /* @__PURE__ */ new Map();
      return Promise.resolve().then(async () => {
        for (const pair of pairs) {
          const key = await pair.key;
          const value = await pair.value;
          if (key.status === "aborted" || value.status === "aborted") {
            return INVALID;
          }
          if (key.status === "dirty" || value.status === "dirty") {
            status.dirty();
          }
          finalMap.set(key.value, value.value);
        }
        return { status: status.value, value: finalMap };
      });
    } else {
      const finalMap = /* @__PURE__ */ new Map();
      for (const pair of pairs) {
        const key = pair.key;
        const value = pair.value;
        if (key.status === "aborted" || value.status === "aborted") {
          return INVALID;
        }
        if (key.status === "dirty" || value.status === "dirty") {
          status.dirty();
        }
        finalMap.set(key.value, value.value);
      }
      return { status: status.value, value: finalMap };
    }
  }
};
ZodMap.create = (keyType, valueType, params) => {
  return new ZodMap({
    valueType,
    keyType,
    typeName: ZodFirstPartyTypeKind.ZodMap,
    ...processCreateParams(params)
  });
};
var ZodSet = class _ZodSet extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.set) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.set,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const def = this._def;
    if (def.minSize !== null) {
      if (ctx.data.size < def.minSize.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_small,
          minimum: def.minSize.value,
          type: "set",
          inclusive: true,
          exact: false,
          message: def.minSize.message
        });
        status.dirty();
      }
    }
    if (def.maxSize !== null) {
      if (ctx.data.size > def.maxSize.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_big,
          maximum: def.maxSize.value,
          type: "set",
          inclusive: true,
          exact: false,
          message: def.maxSize.message
        });
        status.dirty();
      }
    }
    const valueType = this._def.valueType;
    function finalizeSet(elements2) {
      const parsedSet = /* @__PURE__ */ new Set();
      for (const element of elements2) {
        if (element.status === "aborted")
          return INVALID;
        if (element.status === "dirty")
          status.dirty();
        parsedSet.add(element.value);
      }
      return { status: status.value, value: parsedSet };
    }
    const elements = [...ctx.data.values()].map((item, i) => valueType._parse(new ParseInputLazyPath(ctx, item, ctx.path, i)));
    if (ctx.common.async) {
      return Promise.all(elements).then((elements2) => finalizeSet(elements2));
    } else {
      return finalizeSet(elements);
    }
  }
  min(minSize, message) {
    return new _ZodSet({
      ...this._def,
      minSize: { value: minSize, message: errorUtil.toString(message) }
    });
  }
  max(maxSize, message) {
    return new _ZodSet({
      ...this._def,
      maxSize: { value: maxSize, message: errorUtil.toString(message) }
    });
  }
  size(size, message) {
    return this.min(size, message).max(size, message);
  }
  nonempty(message) {
    return this.min(1, message);
  }
};
ZodSet.create = (valueType, params) => {
  return new ZodSet({
    valueType,
    minSize: null,
    maxSize: null,
    typeName: ZodFirstPartyTypeKind.ZodSet,
    ...processCreateParams(params)
  });
};
var ZodFunction = class _ZodFunction extends ZodType {
  constructor() {
    super(...arguments);
    this.validate = this.implement;
  }
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.function) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.function,
        received: ctx.parsedType
      });
      return INVALID;
    }
    function makeArgsIssue(args, error) {
      return makeIssue({
        data: args,
        path: ctx.path,
        errorMaps: [ctx.common.contextualErrorMap, ctx.schemaErrorMap, getErrorMap(), en_default].filter((x) => !!x),
        issueData: {
          code: ZodIssueCode.invalid_arguments,
          argumentsError: error
        }
      });
    }
    function makeReturnsIssue(returns, error) {
      return makeIssue({
        data: returns,
        path: ctx.path,
        errorMaps: [ctx.common.contextualErrorMap, ctx.schemaErrorMap, getErrorMap(), en_default].filter((x) => !!x),
        issueData: {
          code: ZodIssueCode.invalid_return_type,
          returnTypeError: error
        }
      });
    }
    const params = { errorMap: ctx.common.contextualErrorMap };
    const fn = ctx.data;
    if (this._def.returns instanceof ZodPromise) {
      const me = this;
      return OK(async function(...args) {
        const error = new ZodError([]);
        const parsedArgs = await me._def.args.parseAsync(args, params).catch((e) => {
          error.addIssue(makeArgsIssue(args, e));
          throw error;
        });
        const result = await Reflect.apply(fn, this, parsedArgs);
        const parsedReturns = await me._def.returns._def.type.parseAsync(result, params).catch((e) => {
          error.addIssue(makeReturnsIssue(result, e));
          throw error;
        });
        return parsedReturns;
      });
    } else {
      const me = this;
      return OK(function(...args) {
        const parsedArgs = me._def.args.safeParse(args, params);
        if (!parsedArgs.success) {
          throw new ZodError([makeArgsIssue(args, parsedArgs.error)]);
        }
        const result = Reflect.apply(fn, this, parsedArgs.data);
        const parsedReturns = me._def.returns.safeParse(result, params);
        if (!parsedReturns.success) {
          throw new ZodError([makeReturnsIssue(result, parsedReturns.error)]);
        }
        return parsedReturns.data;
      });
    }
  }
  parameters() {
    return this._def.args;
  }
  returnType() {
    return this._def.returns;
  }
  args(...items) {
    return new _ZodFunction({
      ...this._def,
      args: ZodTuple.create(items).rest(ZodUnknown.create())
    });
  }
  returns(returnType) {
    return new _ZodFunction({
      ...this._def,
      returns: returnType
    });
  }
  implement(func) {
    const validatedFunc = this.parse(func);
    return validatedFunc;
  }
  strictImplement(func) {
    const validatedFunc = this.parse(func);
    return validatedFunc;
  }
  static create(args, returns, params) {
    return new _ZodFunction({
      args: args ? args : ZodTuple.create([]).rest(ZodUnknown.create()),
      returns: returns || ZodUnknown.create(),
      typeName: ZodFirstPartyTypeKind.ZodFunction,
      ...processCreateParams(params)
    });
  }
};
var ZodLazy = class extends ZodType {
  get schema() {
    return this._def.getter();
  }
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const lazySchema = this._def.getter();
    return lazySchema._parse({ data: ctx.data, path: ctx.path, parent: ctx });
  }
};
ZodLazy.create = (getter, params) => {
  return new ZodLazy({
    getter,
    typeName: ZodFirstPartyTypeKind.ZodLazy,
    ...processCreateParams(params)
  });
};
var ZodLiteral = class extends ZodType {
  _parse(input) {
    if (input.data !== this._def.value) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        received: ctx.data,
        code: ZodIssueCode.invalid_literal,
        expected: this._def.value
      });
      return INVALID;
    }
    return { status: "valid", value: input.data };
  }
  get value() {
    return this._def.value;
  }
};
ZodLiteral.create = (value, params) => {
  return new ZodLiteral({
    value,
    typeName: ZodFirstPartyTypeKind.ZodLiteral,
    ...processCreateParams(params)
  });
};
function createZodEnum(values, params) {
  return new ZodEnum({
    values,
    typeName: ZodFirstPartyTypeKind.ZodEnum,
    ...processCreateParams(params)
  });
}
var ZodEnum = class _ZodEnum extends ZodType {
  _parse(input) {
    if (typeof input.data !== "string") {
      const ctx = this._getOrReturnCtx(input);
      const expectedValues = this._def.values;
      addIssueToContext(ctx, {
        expected: util.joinValues(expectedValues),
        received: ctx.parsedType,
        code: ZodIssueCode.invalid_type
      });
      return INVALID;
    }
    if (!this._cache) {
      this._cache = new Set(this._def.values);
    }
    if (!this._cache.has(input.data)) {
      const ctx = this._getOrReturnCtx(input);
      const expectedValues = this._def.values;
      addIssueToContext(ctx, {
        received: ctx.data,
        code: ZodIssueCode.invalid_enum_value,
        options: expectedValues
      });
      return INVALID;
    }
    return OK(input.data);
  }
  get options() {
    return this._def.values;
  }
  get enum() {
    const enumValues = {};
    for (const val of this._def.values) {
      enumValues[val] = val;
    }
    return enumValues;
  }
  get Values() {
    const enumValues = {};
    for (const val of this._def.values) {
      enumValues[val] = val;
    }
    return enumValues;
  }
  get Enum() {
    const enumValues = {};
    for (const val of this._def.values) {
      enumValues[val] = val;
    }
    return enumValues;
  }
  extract(values, newDef = this._def) {
    return _ZodEnum.create(values, {
      ...this._def,
      ...newDef
    });
  }
  exclude(values, newDef = this._def) {
    return _ZodEnum.create(this.options.filter((opt) => !values.includes(opt)), {
      ...this._def,
      ...newDef
    });
  }
};
ZodEnum.create = createZodEnum;
var ZodNativeEnum = class extends ZodType {
  _parse(input) {
    const nativeEnumValues = util.getValidEnumValues(this._def.values);
    const ctx = this._getOrReturnCtx(input);
    if (ctx.parsedType !== ZodParsedType.string && ctx.parsedType !== ZodParsedType.number) {
      const expectedValues = util.objectValues(nativeEnumValues);
      addIssueToContext(ctx, {
        expected: util.joinValues(expectedValues),
        received: ctx.parsedType,
        code: ZodIssueCode.invalid_type
      });
      return INVALID;
    }
    if (!this._cache) {
      this._cache = new Set(util.getValidEnumValues(this._def.values));
    }
    if (!this._cache.has(input.data)) {
      const expectedValues = util.objectValues(nativeEnumValues);
      addIssueToContext(ctx, {
        received: ctx.data,
        code: ZodIssueCode.invalid_enum_value,
        options: expectedValues
      });
      return INVALID;
    }
    return OK(input.data);
  }
  get enum() {
    return this._def.values;
  }
};
ZodNativeEnum.create = (values, params) => {
  return new ZodNativeEnum({
    values,
    typeName: ZodFirstPartyTypeKind.ZodNativeEnum,
    ...processCreateParams(params)
  });
};
var ZodPromise = class extends ZodType {
  unwrap() {
    return this._def.type;
  }
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.promise && ctx.common.async === false) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.promise,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const promisified = ctx.parsedType === ZodParsedType.promise ? ctx.data : Promise.resolve(ctx.data);
    return OK(promisified.then((data) => {
      return this._def.type.parseAsync(data, {
        path: ctx.path,
        errorMap: ctx.common.contextualErrorMap
      });
    }));
  }
};
ZodPromise.create = (schema2, params) => {
  return new ZodPromise({
    type: schema2,
    typeName: ZodFirstPartyTypeKind.ZodPromise,
    ...processCreateParams(params)
  });
};
var ZodEffects = class extends ZodType {
  innerType() {
    return this._def.schema;
  }
  sourceType() {
    return this._def.schema._def.typeName === ZodFirstPartyTypeKind.ZodEffects ? this._def.schema.sourceType() : this._def.schema;
  }
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    const effect = this._def.effect || null;
    const checkCtx = {
      addIssue: (arg) => {
        addIssueToContext(ctx, arg);
        if (arg.fatal) {
          status.abort();
        } else {
          status.dirty();
        }
      },
      get path() {
        return ctx.path;
      }
    };
    checkCtx.addIssue = checkCtx.addIssue.bind(checkCtx);
    if (effect.type === "preprocess") {
      const processed = effect.transform(ctx.data, checkCtx);
      if (ctx.common.async) {
        return Promise.resolve(processed).then(async (processed2) => {
          if (status.value === "aborted")
            return INVALID;
          const result = await this._def.schema._parseAsync({
            data: processed2,
            path: ctx.path,
            parent: ctx
          });
          if (result.status === "aborted")
            return INVALID;
          if (result.status === "dirty")
            return DIRTY(result.value);
          if (status.value === "dirty")
            return DIRTY(result.value);
          return result;
        });
      } else {
        if (status.value === "aborted")
          return INVALID;
        const result = this._def.schema._parseSync({
          data: processed,
          path: ctx.path,
          parent: ctx
        });
        if (result.status === "aborted")
          return INVALID;
        if (result.status === "dirty")
          return DIRTY(result.value);
        if (status.value === "dirty")
          return DIRTY(result.value);
        return result;
      }
    }
    if (effect.type === "refinement") {
      const executeRefinement = (acc) => {
        const result = effect.refinement(acc, checkCtx);
        if (ctx.common.async) {
          return Promise.resolve(result);
        }
        if (result instanceof Promise) {
          throw new Error("Async refinement encountered during synchronous parse operation. Use .parseAsync instead.");
        }
        return acc;
      };
      if (ctx.common.async === false) {
        const inner = this._def.schema._parseSync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        });
        if (inner.status === "aborted")
          return INVALID;
        if (inner.status === "dirty")
          status.dirty();
        executeRefinement(inner.value);
        return { status: status.value, value: inner.value };
      } else {
        return this._def.schema._parseAsync({ data: ctx.data, path: ctx.path, parent: ctx }).then((inner) => {
          if (inner.status === "aborted")
            return INVALID;
          if (inner.status === "dirty")
            status.dirty();
          return executeRefinement(inner.value).then(() => {
            return { status: status.value, value: inner.value };
          });
        });
      }
    }
    if (effect.type === "transform") {
      if (ctx.common.async === false) {
        const base = this._def.schema._parseSync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        });
        if (!isValid(base))
          return INVALID;
        const result = effect.transform(base.value, checkCtx);
        if (result instanceof Promise) {
          throw new Error(`Asynchronous transform encountered during synchronous parse operation. Use .parseAsync instead.`);
        }
        return { status: status.value, value: result };
      } else {
        return this._def.schema._parseAsync({ data: ctx.data, path: ctx.path, parent: ctx }).then((base) => {
          if (!isValid(base))
            return INVALID;
          return Promise.resolve(effect.transform(base.value, checkCtx)).then((result) => ({
            status: status.value,
            value: result
          }));
        });
      }
    }
    util.assertNever(effect);
  }
};
ZodEffects.create = (schema2, effect, params) => {
  return new ZodEffects({
    schema: schema2,
    typeName: ZodFirstPartyTypeKind.ZodEffects,
    effect,
    ...processCreateParams(params)
  });
};
ZodEffects.createWithPreprocess = (preprocess, schema2, params) => {
  return new ZodEffects({
    schema: schema2,
    effect: { type: "preprocess", transform: preprocess },
    typeName: ZodFirstPartyTypeKind.ZodEffects,
    ...processCreateParams(params)
  });
};
var ZodOptional = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType === ZodParsedType.undefined) {
      return OK(void 0);
    }
    return this._def.innerType._parse(input);
  }
  unwrap() {
    return this._def.innerType;
  }
};
ZodOptional.create = (type, params) => {
  return new ZodOptional({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodOptional,
    ...processCreateParams(params)
  });
};
var ZodNullable = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType === ZodParsedType.null) {
      return OK(null);
    }
    return this._def.innerType._parse(input);
  }
  unwrap() {
    return this._def.innerType;
  }
};
ZodNullable.create = (type, params) => {
  return new ZodNullable({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodNullable,
    ...processCreateParams(params)
  });
};
var ZodDefault = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    let data = ctx.data;
    if (ctx.parsedType === ZodParsedType.undefined) {
      data = this._def.defaultValue();
    }
    return this._def.innerType._parse({
      data,
      path: ctx.path,
      parent: ctx
    });
  }
  removeDefault() {
    return this._def.innerType;
  }
};
ZodDefault.create = (type, params) => {
  return new ZodDefault({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodDefault,
    defaultValue: typeof params.default === "function" ? params.default : () => params.default,
    ...processCreateParams(params)
  });
};
var ZodCatch = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const newCtx = {
      ...ctx,
      common: {
        ...ctx.common,
        issues: []
      }
    };
    const result = this._def.innerType._parse({
      data: newCtx.data,
      path: newCtx.path,
      parent: {
        ...newCtx
      }
    });
    if (isAsync(result)) {
      return result.then((result2) => {
        return {
          status: "valid",
          value: result2.status === "valid" ? result2.value : this._def.catchValue({
            get error() {
              return new ZodError(newCtx.common.issues);
            },
            input: newCtx.data
          })
        };
      });
    } else {
      return {
        status: "valid",
        value: result.status === "valid" ? result.value : this._def.catchValue({
          get error() {
            return new ZodError(newCtx.common.issues);
          },
          input: newCtx.data
        })
      };
    }
  }
  removeCatch() {
    return this._def.innerType;
  }
};
ZodCatch.create = (type, params) => {
  return new ZodCatch({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodCatch,
    catchValue: typeof params.catch === "function" ? params.catch : () => params.catch,
    ...processCreateParams(params)
  });
};
var ZodNaN = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.nan) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.nan,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return { status: "valid", value: input.data };
  }
};
ZodNaN.create = (params) => {
  return new ZodNaN({
    typeName: ZodFirstPartyTypeKind.ZodNaN,
    ...processCreateParams(params)
  });
};
var BRAND = Symbol("zod_brand");
var ZodBranded = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const data = ctx.data;
    return this._def.type._parse({
      data,
      path: ctx.path,
      parent: ctx
    });
  }
  unwrap() {
    return this._def.type;
  }
};
var ZodPipeline = class _ZodPipeline extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.common.async) {
      const handleAsync = async () => {
        const inResult = await this._def.in._parseAsync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        });
        if (inResult.status === "aborted")
          return INVALID;
        if (inResult.status === "dirty") {
          status.dirty();
          return DIRTY(inResult.value);
        } else {
          return this._def.out._parseAsync({
            data: inResult.value,
            path: ctx.path,
            parent: ctx
          });
        }
      };
      return handleAsync();
    } else {
      const inResult = this._def.in._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      });
      if (inResult.status === "aborted")
        return INVALID;
      if (inResult.status === "dirty") {
        status.dirty();
        return {
          status: "dirty",
          value: inResult.value
        };
      } else {
        return this._def.out._parseSync({
          data: inResult.value,
          path: ctx.path,
          parent: ctx
        });
      }
    }
  }
  static create(a, b) {
    return new _ZodPipeline({
      in: a,
      out: b,
      typeName: ZodFirstPartyTypeKind.ZodPipeline
    });
  }
};
var ZodReadonly = class extends ZodType {
  _parse(input) {
    const result = this._def.innerType._parse(input);
    const freeze = (data) => {
      if (isValid(data)) {
        data.value = Object.freeze(data.value);
      }
      return data;
    };
    return isAsync(result) ? result.then((data) => freeze(data)) : freeze(result);
  }
  unwrap() {
    return this._def.innerType;
  }
};
ZodReadonly.create = (type, params) => {
  return new ZodReadonly({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodReadonly,
    ...processCreateParams(params)
  });
};
function cleanParams(params, data) {
  const p = typeof params === "function" ? params(data) : typeof params === "string" ? { message: params } : params;
  const p2 = typeof p === "string" ? { message: p } : p;
  return p2;
}
function custom(check2, _params = {}, fatal) {
  if (check2)
    return ZodAny.create().superRefine((data, ctx) => {
      const r = check2(data);
      if (r instanceof Promise) {
        return r.then((r2) => {
          if (!r2) {
            const params = cleanParams(_params, data);
            const _fatal = params.fatal ?? fatal ?? true;
            ctx.addIssue({ code: "custom", ...params, fatal: _fatal });
          }
        });
      }
      if (!r) {
        const params = cleanParams(_params, data);
        const _fatal = params.fatal ?? fatal ?? true;
        ctx.addIssue({ code: "custom", ...params, fatal: _fatal });
      }
      return;
    });
  return ZodAny.create();
}
var late = {
  object: ZodObject.lazycreate
};
var ZodFirstPartyTypeKind;
(function(ZodFirstPartyTypeKind2) {
  ZodFirstPartyTypeKind2["ZodString"] = "ZodString";
  ZodFirstPartyTypeKind2["ZodNumber"] = "ZodNumber";
  ZodFirstPartyTypeKind2["ZodNaN"] = "ZodNaN";
  ZodFirstPartyTypeKind2["ZodBigInt"] = "ZodBigInt";
  ZodFirstPartyTypeKind2["ZodBoolean"] = "ZodBoolean";
  ZodFirstPartyTypeKind2["ZodDate"] = "ZodDate";
  ZodFirstPartyTypeKind2["ZodSymbol"] = "ZodSymbol";
  ZodFirstPartyTypeKind2["ZodUndefined"] = "ZodUndefined";
  ZodFirstPartyTypeKind2["ZodNull"] = "ZodNull";
  ZodFirstPartyTypeKind2["ZodAny"] = "ZodAny";
  ZodFirstPartyTypeKind2["ZodUnknown"] = "ZodUnknown";
  ZodFirstPartyTypeKind2["ZodNever"] = "ZodNever";
  ZodFirstPartyTypeKind2["ZodVoid"] = "ZodVoid";
  ZodFirstPartyTypeKind2["ZodArray"] = "ZodArray";
  ZodFirstPartyTypeKind2["ZodObject"] = "ZodObject";
  ZodFirstPartyTypeKind2["ZodUnion"] = "ZodUnion";
  ZodFirstPartyTypeKind2["ZodDiscriminatedUnion"] = "ZodDiscriminatedUnion";
  ZodFirstPartyTypeKind2["ZodIntersection"] = "ZodIntersection";
  ZodFirstPartyTypeKind2["ZodTuple"] = "ZodTuple";
  ZodFirstPartyTypeKind2["ZodRecord"] = "ZodRecord";
  ZodFirstPartyTypeKind2["ZodMap"] = "ZodMap";
  ZodFirstPartyTypeKind2["ZodSet"] = "ZodSet";
  ZodFirstPartyTypeKind2["ZodFunction"] = "ZodFunction";
  ZodFirstPartyTypeKind2["ZodLazy"] = "ZodLazy";
  ZodFirstPartyTypeKind2["ZodLiteral"] = "ZodLiteral";
  ZodFirstPartyTypeKind2["ZodEnum"] = "ZodEnum";
  ZodFirstPartyTypeKind2["ZodEffects"] = "ZodEffects";
  ZodFirstPartyTypeKind2["ZodNativeEnum"] = "ZodNativeEnum";
  ZodFirstPartyTypeKind2["ZodOptional"] = "ZodOptional";
  ZodFirstPartyTypeKind2["ZodNullable"] = "ZodNullable";
  ZodFirstPartyTypeKind2["ZodDefault"] = "ZodDefault";
  ZodFirstPartyTypeKind2["ZodCatch"] = "ZodCatch";
  ZodFirstPartyTypeKind2["ZodPromise"] = "ZodPromise";
  ZodFirstPartyTypeKind2["ZodBranded"] = "ZodBranded";
  ZodFirstPartyTypeKind2["ZodPipeline"] = "ZodPipeline";
  ZodFirstPartyTypeKind2["ZodReadonly"] = "ZodReadonly";
})(ZodFirstPartyTypeKind || (ZodFirstPartyTypeKind = {}));
var instanceOfType = (cls, params = {
  message: `Input not instance of ${cls.name}`
}) => custom((data) => data instanceof cls, params);
var stringType = ZodString.create;
var numberType = ZodNumber.create;
var nanType = ZodNaN.create;
var bigIntType = ZodBigInt.create;
var booleanType = ZodBoolean.create;
var dateType = ZodDate.create;
var symbolType = ZodSymbol.create;
var undefinedType = ZodUndefined.create;
var nullType = ZodNull.create;
var anyType = ZodAny.create;
var unknownType = ZodUnknown.create;
var neverType = ZodNever.create;
var voidType = ZodVoid.create;
var arrayType = ZodArray.create;
var objectType = ZodObject.create;
var strictObjectType = ZodObject.strictCreate;
var unionType = ZodUnion.create;
var discriminatedUnionType = ZodDiscriminatedUnion.create;
var intersectionType = ZodIntersection.create;
var tupleType = ZodTuple.create;
var recordType = ZodRecord.create;
var mapType = ZodMap.create;
var setType = ZodSet.create;
var functionType = ZodFunction.create;
var lazyType = ZodLazy.create;
var literalType = ZodLiteral.create;
var enumType = ZodEnum.create;
var nativeEnumType = ZodNativeEnum.create;
var promiseType = ZodPromise.create;
var effectsType = ZodEffects.create;
var optionalType = ZodOptional.create;
var nullableType = ZodNullable.create;
var preprocessType = ZodEffects.createWithPreprocess;
var pipelineType = ZodPipeline.create;
var ostring = () => stringType().optional();
var onumber = () => numberType().optional();
var oboolean = () => booleanType().optional();
var coerce = {
  string: ((arg) => ZodString.create({ ...arg, coerce: true })),
  number: ((arg) => ZodNumber.create({ ...arg, coerce: true })),
  boolean: ((arg) => ZodBoolean.create({
    ...arg,
    coerce: true
  })),
  bigint: ((arg) => ZodBigInt.create({ ...arg, coerce: true })),
  date: ((arg) => ZodDate.create({ ...arg, coerce: true }))
};
var NEVER = INVALID;

// src/core/cli-login.ts
import { spawn as spawn2 } from "node:child_process";
import { homedir as homedir3 } from "node:os";
import { isAbsolute, resolve as resolve4 } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { stripVTControlCharacters } from "node:util";

// src/core/envprobe.ts
import { accessSync, constants, existsSync as existsSync2, readdirSync, readFileSync as readFileSync5, statSync as statSync2 } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { delimiter, join as join6, resolve as resolve3 } from "node:path";

// src/core/config.ts
import { createHash, randomUUID as randomUUID2 } from "node:crypto";
import { readFileSync as readFileSync2, renameSync as renameSync2, rmSync as rmSync3, writeFileSync as writeFileSync2 } from "node:fs";
import { homedir } from "node:os";
import { join as join2, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

// src/shared/types.ts
var DEFAULT_CONFIG = {
  version: 2,
  members: [
    {
      id: "codex-main",
      name: "GPT (Codex CLI)",
      providerId: "codex-cli",
      model: "gpt-6.3-astra",
      effort: "xhigh",
      timeoutSec: 0,
      enabled: true
    },
    {
      id: "openai-fallback",
      name: "OpenAI API",
      providerId: "openai",
      model: "gpt-4.1",
      effort: "high",
      timeoutSec: 0,
      enabled: true
    },
    {
      id: "deepseek-cli",
      name: "DeepSeek (\u53EA\u8BFB\u4EE3\u7801\u901A\u9053)",
      providerId: "claude-code",
      model: "deepseek-v4.1-flash",
      apiModel: "deepseek-flash",
      timeoutSec: 0,
      enabled: true
    },
    {
      id: "deepseek-api",
      name: "DeepSeek API",
      providerId: "deepseek",
      model: "deepseek-flash",
      timeoutSec: 0,
      enabled: true
    },
    {
      id: "clipboard-handoff",
      name: "\u526A\u8D34\u677F\u63A5\u529B\uFF08\u4EFB\u610F\u7F51\u9875 AI\uFF09",
      providerId: "clipboard",
      model: "manual-web-ai",
      timeoutSec: 0,
      enabled: true
    }
  ],
  roles: {
    advisor: {
      candidates: ["deepseek-cli", "deepseek-api", "clipboard-handoff"]
    },
    worker: {
      candidates: ["codex-main", "openai-fallback"]
    },
    reviewer: {
      candidates: ["codex-main", "openai-fallback", "deepseek-api"],
      deepReviewEffort: "ultra",
      maxReviewRounds: 2
    }
  },
  security: {
    redactSecrets: true
  },
  ui: {
    locale: "zh-CN"
  }
};

// src/core/lock.ts
import { closeSync, mkdirSync, openSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
var STALE_LOCK_MS = 3e4;
var LOCK_WAIT_MS = 5e3;
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
function withFileLock(lockPath, fn) {
  mkdirSync(dirname(lockPath), { recursive: true, mode: 448 });
  const deadline = Date.now() + LOCK_WAIT_MS;
  let fd = null;
  while (fd === null) {
    try {
      fd = openSync(lockPath, "wx", 384);
    } catch (error) {
      const code = error.code;
      if (code !== "EEXIST") throw error;
      try {
        const st = statSync(lockPath);
        if (Date.now() - st.mtimeMs > STALE_LOCK_MS) {
          rmSync(lockPath, { force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error("\u5E76\u53D1\u64CD\u4F5C\u7B49\u5F85\u6587\u4EF6\u9501\u8D85\u65F6\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002");
      }
      sleepSync(15);
    }
  }
  try {
    return fn();
  } finally {
    try {
      closeSync(fd);
    } catch {
    }
    rmSync(lockPath, { force: true });
  }
}

// src/core/providers/catalog.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

// src/core/private-files.ts
import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync as mkdirSync2, renameSync, rmSync as rmSync2, writeFileSync } from "node:fs";
import { dirname as dirname2 } from "node:path";
function checkedPath(path, kind = "file", privateMode = false) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return;
  if (stat.isSymbolicLink() || !(kind === "file" ? stat.isFile() : stat.isDirectory())) {
    throw new Error("Unsafe file type or symlink");
  }
  if (privateMode && process.platform !== "win32" && (stat.mode & 63) !== 0) {
    throw new Error("Insecure permissions on private file or directory");
  }
  return stat;
}
function ensurePrivateDirectory(path) {
  if (!checkedPath(path, "directory", true)) {
    mkdirSync2(path, { recursive: true, mode: 448 });
    checkedPath(path, "directory", true);
  }
}
function writePrivateAtomic(file, content) {
  checkedPath(dirname2(file), "directory");
  checkedPath(file);
  const tmp = file + "." + randomUUID() + ".tmp";
  writeFileSync(tmp, content, { flag: "wx", mode: 384 });
  try {
    checkedPath(file);
    renameSync(tmp, file);
  } finally {
    rmSync2(tmp, { force: true });
  }
}

// src/core/providers/catalog.ts
var geminiKeys = "https://aistudio.google.com/apikey";
var zhipuKeys = "https://bigmodel.cn/usercenter/proj-mgmt/apikeys";
var arkKeys = "https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey";
function api(id, label2, labelEn, category, baseUrl, credentialEnv, defaultModel, modelSuggestions, keyConsoleUrl) {
  return {
    id,
    label: label2,
    labelEn,
    category,
    source: "builtin",
    adapter: "openai-chat",
    billingKind: category === "subscription" ? "subscription" : category === "local" ? "free" : "api",
    baseUrl,
    ...credentialEnv ? { credentialEnv } : { apiKeyRequired: false },
    ...keyConsoleUrl && { keyConsoleUrl },
    defaultModel,
    modelSuggestions,
    capabilities: ["chat", "review"]
  };
}
var BUILTIN_PROVIDERS = [
  {
    id: "codex-cli",
    label: "Codex CLI",
    labelEn: "Codex CLI",
    category: "cli",
    source: "builtin",
    billingKind: "subscription",
    loginCommand: "codex login",
    badge: "ChatGPT \u8BA2\u9605",
    adapter: "codex-cli",
    supportsEffort: true,
    capabilities: ["chat", "read-dir", "write-sandbox", "review"],
    defaultModel: "gpt-6.3-astra",
    modelSuggestions: ["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.2-astra"]
  },
  {
    id: "claude-code",
    label: "Claude Code",
    labelEn: "Claude Code",
    category: "cli",
    source: "builtin",
    billingKind: "subscription",
    loginCommand: "claude auth login",
    badge: "Claude \u8BA2\u9605",
    adapter: "claude-cli",
    capabilities: ["chat", "read-dir"],
    defaultModel: "claude-sonnet-4-5",
    modelSuggestions: ["claude-sonnet-4-5", "claude-opus-4-1", "deepseek-v4.1-flash"]
  },
  {
    id: "gemini-cli",
    label: "Gemini CLI",
    labelEn: "Gemini CLI",
    category: "cli",
    source: "builtin",
    billingKind: "subscription",
    loginCommand: "gemini",
    adapter: "gemini-cli",
    capabilities: ["chat", "read-dir"],
    keyConsoleUrl: geminiKeys,
    defaultModel: "gemini-2.5-pro",
    modelSuggestions: ["gemini-2.5-pro", "gemini-2.5-flash"]
  },
  {
    ...api(
      "zhipu-coding",
      "\u667A\u8C31 GLM Coding Plan",
      "Zhipu GLM Coding Plan",
      "subscription",
      "https://open.bigmodel.cn/api/coding/paas/v4",
      "ZHIPU_CODING_API_KEY",
      "glm-4.7",
      ["glm-4.7", "glm-4.6", "glm-4.5"],
      zhipuKeys
    ),
    docsUrl: "https://docs.bigmodel.cn/cn/coding-plan/overview"
  },
  {
    ...api(
      "bailian-coding",
      "\u963F\u91CC\u4E91\u767E\u70BC Coding Plan",
      "Alibaba Bailian Coding Plan",
      "subscription",
      "https://coding.dashscope.aliyuncs.com/v1",
      "DASHSCOPE_CODING_API_KEY",
      "qwen3-coder-plus",
      ["qwen3-coder-plus", "qwen3.5-plus", "kimi-k2.5", "glm-4.7"],
      "https://bailian.console.aliyun.com/?tab=coding-plan"
    ),
    docsUrl: "https://help.aliyun.com/zh/model-studio/coding-plan"
  },
  {
    ...api(
      "volcengine-coding",
      "\u706B\u5C71\u65B9\u821F Coding Plan",
      "Volcengine Ark Coding Plan",
      "subscription",
      "https://ark.cn-beijing.volces.com/api/coding/v3",
      "ARK_CODING_API_KEY",
      "doubao-seed-code-preview",
      ["doubao-seed-code-preview", "deepseek-v3.2", "kimi-k2.5"],
      arkKeys
    ),
    docsUrl: "https://www.volcengine.com/docs/82379"
  },
  {
    ...api(
      "kimi-coding",
      "Kimi Code \u4F1A\u5458\u8BA2\u9605",
      "Kimi Code Plan",
      "subscription",
      "https://api.kimi.com/coding/v1",
      "MOONSHOT_CODING_API_KEY",
      "kimi-for-coding",
      ["kimi-for-coding", "kimi-k2.5"],
      "https://www.kimi.com/code"
    ),
    docsUrl: "https://www.kimi.com/coding"
  },
  api(
    "deepseek",
    "\u6DF1\u5EA6\u6C42\u7D22",
    "DeepSeek",
    "cloud-cn",
    "https://api.deepseek.com",
    "DEEPSEEK_API_KEY",
    "deepseek-flash",
    ["deepseek-flash", "deepseek-v4-pro", "deepseek-chat", "deepseek-reasoner"],
    "https://platform.deepseek.com/api_keys"
  ),
  api(
    "qwen",
    "\u901A\u4E49\u5343\u95EE",
    "Qwen",
    "cloud-cn",
    "https://dashscope.aliyuncs.com/compatible-mode/v1",
    "DASHSCOPE_API_KEY",
    "qwen-plus",
    ["qwen-max", "qwen-plus", "qwen3-coder-plus"],
    "https://bailian.console.aliyun.com/?tab=model#/api-key"
  ),
  api(
    "kimi",
    "\u6708\u4E4B\u6697\u9762",
    "Kimi",
    "cloud-cn",
    "https://api.moonshot.cn/v1",
    "MOONSHOT_API_KEY",
    "kimi-k2-0905-preview",
    ["kimi-k2-0905-preview", "moonshot-v1-128k"],
    "https://platform.moonshot.cn/console/api-keys"
  ),
  api(
    "zhipu",
    "\u667A\u8C31",
    "Zhipu",
    "cloud-cn",
    "https://open.bigmodel.cn/api/paas/v4",
    "ZHIPUAI_API_KEY",
    "glm-4.5",
    ["glm-4.5", "glm-4.5-air"],
    zhipuKeys
  ),
  api(
    "doubao",
    "\u8C46\u5305",
    "Doubao",
    "cloud-cn",
    "https://ark.cn-beijing.volces.com/api/v3",
    "ARK_API_KEY",
    "doubao-seed-1-6-250615",
    ["doubao-seed-1-6-250615", "doubao-1-5-pro-32k-250115"],
    arkKeys
  ),
  api(
    "siliconflow",
    "\u7845\u57FA\u6D41\u52A8",
    "SiliconFlow",
    "cloud-cn",
    "https://api.siliconflow.cn/v1",
    "SILICONFLOW_API_KEY",
    "deepseek-ai/DeepSeek-V3",
    ["deepseek-ai/DeepSeek-V3", "Qwen/Qwen3-Coder-480B-A35B-Instruct"],
    "https://cloud.siliconflow.cn/account/ak"
  ),
  { ...api(
    "openai",
    "OpenAI",
    "OpenAI",
    "cloud-global",
    "https://api.openai.com/v1",
    "OPENAI_API_KEY",
    "gpt-4.1",
    ["gpt-4.1", "o3", "o4-mini"],
    "https://platform.openai.com/api-keys"
  ), supportsEffort: true },
  {
    ...api(
      "anthropic",
      "Anthropic",
      "Anthropic",
      "cloud-global",
      "https://api.anthropic.com",
      "ANTHROPIC_API_KEY",
      "claude-sonnet-4-5",
      ["claude-sonnet-4-5", "claude-opus-4-1"],
      "https://console.anthropic.com/settings/keys"
    ),
    adapter: "anthropic-messages"
  },
  api(
    "openrouter",
    "OpenRouter",
    "OpenRouter",
    "cloud-global",
    "https://openrouter.ai/api/v1",
    "OPENROUTER_API_KEY",
    "anthropic/claude-sonnet-4.5",
    ["anthropic/claude-sonnet-4.5", "openai/gpt-4.1", "deepseek/deepseek-r1"],
    "https://openrouter.ai/keys"
  ),
  api(
    "gemini-api",
    "Gemini API",
    "Gemini API",
    "cloud-global",
    "https://generativelanguage.googleapis.com/v1beta/openai",
    "GEMINI_API_KEY",
    "gemini-2.5-pro",
    ["gemini-2.5-pro", "gemini-2.5-flash"],
    geminiKeys
  ),
  api(
    "ollama",
    "Ollama",
    "Ollama",
    "local",
    "http://127.0.0.1:11434/v1",
    void 0,
    "qwen2.5-coder:14b",
    ["qwen2.5-coder:14b", "deepseek-r1:14b", "llama3.3"]
  ),
  api(
    "lmstudio",
    "LM Studio",
    "LM Studio",
    "local",
    "http://127.0.0.1:1234/v1",
    void 0,
    "local-model",
    ["local-model"]
  ),
  {
    id: "clipboard",
    label: "\u526A\u8D34\u677F\u63A5\u529B",
    labelEn: "Clipboard",
    category: "manual",
    source: "builtin",
    adapter: "clipboard",
    defaultModel: "manual-web-ai",
    modelSuggestions: ["manual-web-ai"],
    capabilities: ["chat"]
  }
];
function validEndpoint(value) {
  try {
    if (/[\s\\?#]/.test(value) || !/^https?:\/\/[^/@]+(?:\/|$)/i.test(value)) return false;
    const url = new URL(value);
    if (url.username || url.password || !safeSetting(decodeURIComponent(value))) return false;
    return url.protocol === "https:" || /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(value);
  } catch {
    return false;
  }
}
var modelSchema = external_exports.string().trim().max(256).regex(/^[\w][\w.:/@+-]*$/).refine((value) => safeSetting(value));
var label = external_exports.string().trim().min(1).max(128).refine((value) => safeSetting(value));
var localId = external_exports.string().regex(/^[\w-]{1,48}$/).refine((value) => safeSetting(value));
var localProvider = external_exports.object({
  id: localId,
  label: label.optional(),
  labelEn: label.optional(),
  category: external_exports.enum(["local", "cloud-cn", "cloud-global", "subscription"]).optional(),
  adapter: external_exports.enum(["openai-chat", "anthropic-messages"]),
  baseUrl: external_exports.string().max(2048).refine(validEndpoint),
  credentialEnv: external_exports.string().max(128).regex(SECRET_NAME).optional(),
  apiKeyRequired: external_exports.boolean().optional(),
  defaultModel: modelSchema,
  modelSuggestions: external_exports.array(modelSchema).optional(),
  supportsEffort: external_exports.boolean().optional(),
  source: external_exports.literal("local").optional(),
  capabilities: external_exports.array(external_exports.enum(["chat", "review"])).optional()
}).strict().refine((p) => p.apiKeyRequired === false || !!p.credentialEnv);
function loadProviderCatalog(dataDir) {
  const providers = structuredClone(BUILTIN_PROVIDERS);
  checkedPath(join(dataDir, "providers.local.json"));
  let raw;
  try {
    raw = JSON.parse(readFileSync(join(dataDir, "providers.local.json"), "utf8").replace(/^\uFEFF/, ""));
  } catch (err) {
    if (err instanceof SyntaxError || err.code === "ENOENT") return providers;
    throw err;
  }
  const entries = Array.isArray(raw) ? raw : raw?.providers;
  if (!Array.isArray(entries)) return providers;
  const ids = new Set(providers.map((p) => p.id));
  for (const entry of entries) {
    const parsed = localProvider.safeParse(entry);
    if (!parsed.success) continue;
    const p = parsed.data;
    if (ids.has(p.id.toLowerCase())) continue;
    ids.add(p.id.toLowerCase());
    providers.push({
      ...p,
      source: "local",
      category: p.category ?? "local",
      ...p.category === "subscription" && { billingKind: "subscription" },
      label: p.label ?? p.id,
      labelEn: p.labelEn ?? p.label ?? p.id,
      modelSuggestions: p.modelSuggestions ?? [p.defaultModel],
      capabilities: ["chat", "review"]
    });
  }
  return providers;
}
function editLocalProvider(dataDir, id, entry) {
  const lower = localId.parse(id).toLowerCase();
  if (BUILTIN_PROVIDERS.some((p) => p.id === lower)) throw new Error("Cannot modify a built-in provider");
  const file = join(dataDir, "providers.local.json");
  const lock = file + ".lock";
  checkedPath(dataDir, "directory");
  checkedPath(lock);
  return withFileLock(lock, () => {
    const original = checkedPath(file) ? readFileSync(file, "utf8") : void 0;
    const raw = original === void 0 ? [] : JSON.parse(original.replace(/^\uFEFF/, ""));
    const entries = external_exports.array(localProvider).parse(Array.isArray(raw) ? raw : raw?.providers);
    const next = entries.filter((p) => p.id.toLowerCase() !== lower);
    if (entry) next.push(entry);
    else if (next.length === entries.length) return false;
    const updated = Array.isArray(raw) ? next : { ...raw, providers: next };
    if (original !== void 0) writePrivateAtomic(file + ".bak", original);
    writePrivateAtomic(file, JSON.stringify(updated, null, 2) + "\n");
    return true;
  });
}
function saveLocalProvider(dataDir, entry) {
  const parsed = localProvider.safeParse(entry);
  if (!parsed.success) throw new Error("Invalid local provider");
  const p = parsed.data;
  if (p.credentialEnv && !safeSetting(JSON.stringify(p), [p.credentialEnv])) {
    throw new Error("Provider contains credentials");
  }
  editLocalProvider(dataDir, p.id, p);
  return p;
}
function removeLocalProvider(dataDir, id) {
  return editLocalProvider(dataDir, id);
}
var TEAM_PRESETS = [
  {
    id: "subscription-cli",
    title: "CLI \u8BA2\u9605",
    titleEn: "CLI subscriptions",
    description: "Gemini \u89C4\u5212\uFF0CCodex \u6267\u884C\uFF0CClaude \u5BA1\u67E5\u3002",
    descriptionEn: "Gemini plans, Codex works and Claude reviews."
  },
  {
    id: "cn-coding",
    title: "\u56FD\u4EA7\u7F16\u7A0B\u5957\u9910",
    titleEn: "Chinese Coding Plans",
    description: "\u767E\u70BC\u89C4\u5212\uFF0C\u667A\u8C31\u7ED9\u51FA\u4EE3\u7801\u5EFA\u8BAE\uFF0COllama \u5BA1\u67E5\u3002",
    descriptionEn: "Bailian plans, GLM suggests code and Ollama reviews."
  },
  {
    id: "codex-deepseek",
    title: "Codex \u4E0E DeepSeek",
    titleEn: "Codex and DeepSeek",
    description: "DeepSeek \u89C4\u5212\uFF0CCodex \u6C99\u7BB1\u6267\u884C\u548C\u5BA1\u67E5\u3002",
    descriptionEn: "Plan with DeepSeek and run and review with Codex."
  },
  {
    id: "cn-cloud",
    title: "\u56FD\u4EA7\u4E91\u7AEF",
    titleEn: "Chinese cloud models",
    description: "\u5343\u95EE\u89C4\u5212\uFF0CDeepSeek \u7ED9\u51FA\u4EE3\u7801\u5EFA\u8BAE\uFF0CKimi \u5BA1\u67E5\u3002",
    descriptionEn: "Qwen plans, DeepSeek suggests code and Kimi reviews."
  },
  {
    id: "global-flagship",
    title: "\u56FD\u9645\u65D7\u8230",
    titleEn: "Global flagship",
    description: "Gemini \u89C4\u5212\uFF0COpenAI \u7ED9\u51FA\u4EE3\u7801\u5EFA\u8BAE\uFF0CClaude \u5BA1\u67E5\u3002",
    descriptionEn: "Gemini plans, OpenAI suggests code and Claude reviews."
  },
  {
    id: "local-free",
    title: "\u672C\u5730\u514D\u8D39",
    titleEn: "Local models",
    description: "\u4EC5\u4F7F\u7528 Ollama \u548C LM Studio\u3002",
    descriptionEn: "Use only Ollama and LM Studio."
  }
];
var presetSchema = external_exports.enum(TEAM_PRESETS.map((p) => p.id));
var teams = {
  "subscription-cli": ["codex-cli", "gemini-cli", "claude-code"],
  "cn-coding": ["bailian-coding", "zhipu-coding", "ollama"],
  "cn-cloud": ["qwen", "deepseek", "kimi"],
  "global-flagship": ["gemini-api", "openai", "anthropic"],
  "local-free": ["ollama", "lmstudio"]
};
function buildPresetConfig(presetId, currentUi = DEFAULT_CONFIG.ui, currentSec = DEFAULT_CONFIG.security) {
  const config = structuredClone({ ...DEFAULT_CONFIG, ui: currentUi, security: currentSec });
  if (presetId === "codex-deepseek") return config;
  if (!Object.hasOwn(teams, presetId)) throw new Error("\u672A\u77E5\u56E2\u961F\u9884\u8BBE");
  const team = teams[presetId];
  config.members = team.map((providerId2) => {
    const p = BUILTIN_PROVIDERS.find((x) => x.id === providerId2);
    return { id: providerId2, name: p.label, providerId: providerId2, model: p.defaultModel, timeoutSec: 0, enabled: true };
  });
  const chain = (i) => [...team.slice(i), ...team.slice(0, i)];
  config.roles.advisor.candidates = chain(presetId === "subscription-cli" ? 1 : 0);
  config.roles.worker.candidates = chain(presetId === "local-free" || presetId === "subscription-cli" ? 0 : 1);
  config.roles.reviewer.candidates = chain(team.length - 1);
  return config;
}

// src/core/config.ts
function resolveDataDir(cliDataDir) {
  const custom2 = cliDataDir?.trim() || process.env.M3T_DATA_DIR?.trim();
  if (custom2) return resolve(custom2);
  const root = process.platform === "win32" ? process.env.APPDATA || join2(homedir(), "AppData", "Roaming") : process.platform === "darwin" ? join2(homedir(), "Library", "Application Support") : join2(homedir(), ".config");
  return resolve(root, "multi-model-team");
}
var effortSchema = external_exports.enum(["low", "medium", "high", "xhigh", "max", "ultra", "persistent"]);
var deepSeekModeSchema = external_exports.enum(["auto", "claude-deepseek", "deepseek-api", "clipboard"]);
var gptModeSchema = external_exports.enum(["auto", "codex", "openai-api"]);
var timeoutSchema = external_exports.number().int().min(0).max(2147483);
var memberIdSchema = external_exports.string().regex(/^[\w-]{1,48}$/).refine((value) => safeSetting(value));
var rounds = external_exports.number().int().min(1).max(10);
var binary = external_exports.string().trim().min(1).refine((value) => safeSetting(value)).nullable();
var pathsSchema = external_exports.object({ codexPath: binary.optional(), claudePath: binary.optional() });
var security = external_exports.object({ redactSecrets: external_exports.boolean() }).strict();
var ui = external_exports.object({ locale: external_exports.enum(["zh-CN", "en"]) }).strict();
var member = external_exports.object({
  id: memberIdSchema,
  name: external_exports.string().trim().min(1).max(128).refine((value) => safeSetting(value)),
  providerId: memberIdSchema,
  model: modelSchema,
  apiModel: modelSchema.optional(),
  effort: effortSchema.optional(),
  timeoutSec: timeoutSchema,
  enabled: external_exports.boolean()
}).strict();
var binding = external_exports.object({
  candidates: external_exports.array(memberIdSchema).max(20),
  deepReviewEffort: effortSchema.optional(),
  maxReviewRounds: rounds.optional()
}).strict();
var roles = external_exports.object({ advisor: binding, worker: binding, reviewer: binding }).strict();
var schema = external_exports.object({
  version: external_exports.literal(2),
  members: external_exports.array(member).max(20),
  roles,
  security,
  ui
}).strict();
var patchSchema = schema.partial().extend({ roles: roles.partial().optional() });
var legacy = external_exports.object({
  version: external_exports.literal(1),
  gpt: external_exports.object({
    enabled: external_exports.boolean(),
    provider: gptModeSchema,
    model: modelSchema,
    effort: effortSchema,
    deepReviewEffort: effortSchema,
    timeoutSec: timeoutSchema,
    maxReviewRounds: rounds,
    codexPath: binary.default(null),
    openaiBaseUrl: external_exports.string().default("https://api.openai.com/v1")
  }).strict(),
  deepseek: external_exports.object({
    enabled: external_exports.boolean(),
    provider: deepSeekModeSchema,
    model: modelSchema,
    apiModel: modelSchema,
    timeoutSec: timeoutSchema,
    claudePath: binary.default(null),
    apiBaseUrl: external_exports.string().default("https://api.deepseek.com")
  }).strict(),
  security,
  ui
}).strict();
var oldIds = {
  codex: "codex-main",
  "openai-api": "openai-fallback",
  "claude-deepseek": "deepseek-cli",
  "deepseek-api": "deepseek-api",
  clipboard: "clipboard-handoff"
};
function migrate({ gpt, deepseek, ui: ui2, security: security2 }) {
  const config = buildPresetConfig("codex-deepseek", ui2, security2);
  for (const m of config.members) {
    if (m.providerId === "codex-cli" || m.providerId === "openai") {
      Object.assign(m, { enabled: gpt.enabled, model: gpt.model, effort: gpt.effort, timeoutSec: gpt.timeoutSec });
    } else {
      m.enabled = deepseek.enabled;
      m.timeoutSec = deepseek.timeoutSec;
      if (m.providerId === "claude-code") Object.assign(m, { model: deepseek.model, apiModel: deepseek.apiModel });
      if (m.providerId === "deepseek") m.model = deepseek.apiModel;
    }
  }
  if (deepseek.provider !== "auto") config.roles.advisor.candidates = [oldIds[deepseek.provider]];
  if (gpt.provider !== "auto") config.roles.worker.candidates = [oldIds[gpt.provider]];
  config.roles.reviewer = {
    candidates: [...config.roles.worker.candidates],
    deepReviewEffort: gpt.deepReviewEffort,
    maxReviewRounds: gpt.maxReviewRounds
  };
  return config;
}
function validateLinks(config, dataDir) {
  const ids = new Set(config.members.map((m) => m.id));
  if (ids.size !== config.members.length) throw new Error("\u6210\u5458 ID \u91CD\u590D");
  if (dataDir !== void 0) {
    const catalog = loadProviderCatalog(dataDir);
    const keys = catalog.flatMap((p) => p.source === "local" && p.credentialEnv ? [p.credentialEnv] : []);
    for (const m of config.members) {
      if (!catalog.some((p) => p.id === m.providerId)) throw new Error("\u672A\u77E5\u7684 providerId");
      if (keys.length && [m.id, m.name, m.model, m.apiModel, m.providerId].some((v) => v && !safeSetting(v, keys))) {
        throw new Error("\u914D\u7F6E\u4E0D\u80FD\u5305\u542B\u51ED\u636E");
      }
    }
  }
  for (const { candidates } of Object.values(config.roles)) {
    if (candidates.some((id) => !ids.has(id))) throw new Error("\u5019\u9009\u94FE\u5F15\u7528\u7684 memberId \u4E0D\u5B58\u5728");
    if (new Set(candidates).size !== candidates.length) throw new Error("\u5019\u9009\u6210\u5458\u91CD\u590D");
  }
}
function revisionOf(config) {
  return createHash("sha256").update(JSON.stringify(config)).digest("hex").slice(0, 16);
}
function readDisk(dataDir, strict = false) {
  const defaults = { diskConfig: structuredClone(DEFAULT_CONFIG), paths: {} };
  let raw;
  try {
    raw = readFileSync2(join2(dataDir, "config.json"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return defaults;
    throw error;
  }
  try {
    const json = JSON.parse(raw.replace(/^\uFEFF/, ""));
    if (json?.version === 1) {
      const v1 = legacy.parse(json);
      return {
        diskConfig: migrate(v1),
        originalV1: raw,
        paths: { codexPath: v1.gpt.codexPath, claudePath: v1.deepseek.claudePath }
      };
    }
    const paths = pathsSchema.parse(json);
    const { codexPath, claudePath, ...publicConfig } = json;
    const diskConfig = schema.parse(publicConfig);
    validateLinks(diskConfig);
    return { diskConfig, paths };
  } catch (error) {
    if (!strict) return defaults;
    const reason = error instanceof SyntaxError ? "\u8BED\u6CD5\u9519\u8BEF" : "\u65E0\u6548\u5B57\u6BB5\u6216\u7248\u672C";
    throw new Error("config.json \u5B58\u5728" + reason + "\uFF0C\u5DF2\u62D2\u7EDD\u8986\u76D6\uFF0C\u8BF7\u5148\u624B\u52A8\u4FEE\u590D\u6216\u5907\u4EFD\u3002");
  }
}
var codexVars = ["M3T_CODEX_PATH", "CODEX_BIN", "M3T_GPT_CODEX_PATH"];
var claudeVars = ["M3T_CLAUDE_PATH", "CLAUDE_BIN", "M3T_DEEPSEEK_CLAUDE_PATH"];
function localPaths(dataDir) {
  const { paths } = readDisk(dataDir);
  const lookup = (names) => names.map((key) => binary.safeParse(process.env[key])).find((p) => p.success)?.data;
  return {
    codexPath: lookup(codexVars) ?? paths.codexPath,
    claudePath: lookup(claudeVars) ?? paths.claudePath
  };
}
function effective(disk) {
  const config = structuredClone(disk);
  const active = /* @__PURE__ */ new Set();
  function env(names, rule, apply) {
    for (const name of names) {
      const input = process.env[name]?.trim();
      if (!input) continue;
      const result = rule.safeParse(input);
      if (!result.success) continue;
      active.add(name);
      apply(result.data);
      break;
    }
  }
  const bool = external_exports.string().regex(/^(true|false|1|0)$/i).transform((v) => /^(true|1)$/i.test(v));
  const integer = external_exports.string().regex(/^\d+$/).transform(Number);
  env(["M3T_REDACT_SECRETS"], bool, (v) => config.security.redactSecrets = v);
  env(["M3T_LOCALE", "M3T_UI_LOCALE"], ui.shape.locale, (v) => config.ui.locale = v);
  env(codexVars, binary, () => {
  });
  env(claudeVars, binary, () => {
  });
  for (const m of config.members) {
    const gpt = m.providerId === "codex-cli" || m.providerId === "openai";
    if (!gpt && !["deepseek", "claude-code", "clipboard"].includes(m.providerId)) continue;
    const prefix = gpt ? "M3T_GPT_" : "M3T_DEEPSEEK_";
    env([prefix + "ENABLED"], bool, (v) => m.enabled = v);
    env([prefix + "TIMEOUT_SEC"], integer.pipe(timeoutSchema), (v) => m.timeoutSec = v);
    if (gpt) env([prefix + "EFFORT"], effortSchema, (v) => m.effort = v);
    if (m.providerId !== "clipboard") {
      env(
        m.providerId === "deepseek" ? [prefix + "API_MODEL", prefix + "MODEL"] : [prefix + "MODEL"],
        modelSchema,
        (v) => m.model = v
      );
    }
    if (m.providerId === "claude-code") env([prefix + "API_MODEL"], modelSchema, (v) => m.apiModel = v);
  }
  env(["M3T_GPT_DEEP_REVIEW_EFFORT"], effortSchema, (v) => config.roles.reviewer.deepReviewEffort = v);
  env(["M3T_GPT_MAX_REVIEW_ROUNDS"], integer.pipe(rounds), (v) => config.roles.reviewer.maxReviewRounds = v);
  function select(role, mode) {
    if (mode !== "auto" && config.members.some((m) => m.id === oldIds[mode])) config.roles[role].candidates = [oldIds[mode]];
  }
  env(["M3T_GPT_PROVIDER"], gptModeSchema, (v) => {
    select("worker", v);
    select("reviewer", v);
  });
  env(["M3T_DEEPSEEK_PROVIDER"], deepSeekModeSchema, (v) => select("advisor", v));
  return { config, envOverrides: [...active] };
}
function loadConfigBundle(dataDir) {
  const { diskConfig, originalV1 } = readDisk(dataDir);
  return {
    ...effective(diskConfig),
    diskConfig,
    configRevision: revisionOf(diskConfig),
    migratedFromV1: originalV1 !== void 0
  };
}
function loadConfig(dataDir) {
  return loadConfigBundle(dataDir).config;
}
function updateDisk(dataDir, expectedRevision, update2) {
  return withFileLock(join2(dataDir, "config.lock"), () => {
    const { diskConfig, paths, originalV1 } = readDisk(dataDir, true);
    if (expectedRevision !== void 0 && revisionOf(diskConfig) !== expectedRevision) {
      throw new Error("\u914D\u7F6E\u5DF2\u5728\u5176\u4ED6\u7A97\u53E3\u88AB\u66F4\u65B0\uFF0C\u8BF7\u5148\u70B9\u51FB\u5237\u65B0\u540E\u518D\u4FDD\u5B58\u3002");
    }
    const config = schema.parse(update2(diskConfig));
    validateLinks(config, dataDir);
    const tmp = join2(dataDir, "config." + randomUUID2() + ".tmp");
    try {
      const disk = { ...config, ...paths };
      if (!paths.codexPath) delete disk.codexPath;
      if (!paths.claudePath) delete disk.claudePath;
      writeFileSync2(tmp, JSON.stringify(disk, null, 2) + "\n", { flag: "wx", mode: 384 });
      if (originalV1 !== void 0) {
        writeFileSync2(join2(dataDir, "config.v1.backup." + Date.now() + ".json"), originalV1, { flag: "wx", mode: 384 });
      }
      renameSync2(tmp, join2(dataDir, "config.json"));
    } finally {
      rmSync3(tmp, { force: true });
    }
    return effective(config).config;
  });
}
function removeEchoedOverrides(next, disk) {
  const { config, envOverrides } = effective(disk);
  if (!envOverrides.length) return;
  function restore(value, saved, active) {
    for (const key of Object.keys(active)) {
      if (isDeepStrictEqual(saved[key], active[key]) || !isDeepStrictEqual(value[key], active[key])) continue;
      if (Object.hasOwn(saved, key)) value[key] = saved[key];
      else delete value[key];
    }
  }
  restore(next.security, disk.security, config.security);
  restore(next.ui, disk.ui, config.ui);
  for (const role of Object.keys(disk.roles)) {
    restore(next.roles[role], disk.roles[role], config.roles[role]);
  }
  for (const m of next.members) {
    const index = disk.members.findIndex((old) => old.id === m.id && old.providerId === m.providerId);
    if (index >= 0) restore(m, disk.members[index], config.members[index]);
  }
}
function saveConfig(dataDir, patch, opts) {
  return updateDisk(dataDir, opts?.expectedRevision, (disk) => {
    const result = patchSchema.safeParse(patch);
    if (!result.success) throw new Error("\u914D\u7F6E\u65E0\u6548\uFF0C\u7981\u6B62\u4FEE\u6539\u7279\u6743\u5B57\u6BB5\u3002\u8BF7\u68C0\u67E5\u6210\u5458 ID\u3001\u6A21\u578B\u3001\u6210\u5458\u6570\u91CF\u53CA\u5C97\u4F4D\u8BBE\u7F6E\u3002");
    const input = result.data;
    const next = { ...disk, ...input, roles: { ...disk.roles, ...input.roles } };
    removeEchoedOverrides(next, disk);
    return next;
  });
}
function applyTeamPreset(dataDir, presetId, expectedRevision) {
  return updateDisk(dataDir, expectedRevision, (disk) => buildPresetConfig(presetId, disk.ui, disk.security));
}

// src/core/secrets.ts
import { spawnSync } from "node:child_process";
import { createCipheriv, createDecipheriv, createHash as createHash2, randomBytes } from "node:crypto";
import { readFileSync as readFileSync3 } from "node:fs";
import { join as join4, resolve as resolve2 } from "node:path";

// src/core/runner.ts
import { spawn } from "node:child_process";
import { basename, join as join3 } from "node:path";
import { performance } from "node:perf_hooks";
var windows = process.platform === "win32";
function systemProgram(name) {
  return join3(process.env.SystemRoot || "C:\\Windows", "System32", name);
}
function buildMinimalEnv() {
  const keys = windows ? ["SystemRoot", "COMSPEC", "WINDIR", "PATH", "TEMP", "TMP"] : ["PATH", "HOME", "LANG", "LC_ALL", "DISPLAY", "WAYLAND_DISPLAY", "XDG_RUNTIME_DIR", "TMPDIR"];
  const out = {};
  for (const k of keys) {
    if (process.env[k] !== void 0) out[k] = process.env[k];
  }
  return out;
}
function invocation(command, args, env) {
  if (!windows || !/\.(cmd|bat)$/i.test(command)) return { command, args, windowsVerbatimArguments: false };
  const refs = [command, ...args].map((arg, i) => {
    if (!arg) return '""';
    if (/["%!\x00-\x1f^&|<>]/.test(arg)) throw new Error("\u6279\u5904\u7406\u53C2\u6570\u5305\u542B\u4E0D\u5B89\u5168\u5B57\u7B26\uFF0C\u8BF7\u6307\u5B9A\u539F\u751F\u53EF\u6267\u884C\u6587\u4EF6");
    const name = "M3T_BATCH_ARG_" + i;
    env[name] = arg;
    return '"%' + name + '%"';
  });
  return {
    command: systemProgram("cmd.exe"),
    args: ["/d", "/v:off", "/s", "/c", '"' + refs.join(" ") + '"'],
    windowsVerbatimArguments: true
  };
}
function killTree(pid, fallback) {
  if (!windows) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      fallback();
    }
    return;
  }
  try {
    const killer = spawn(
      systemProgram("taskkill.exe"),
      ["/T", "/F", "/PID", String(pid)],
      { windowsHide: true, shell: false, stdio: "ignore", env: buildMinimalEnv() }
    );
    killer.once("error", fallback);
    killer.once("exit", (code) => {
      if (code !== 0) fallback();
    });
  } catch {
    fallback();
  }
}
async function runSubprocess(opts) {
  const started = performance.now();
  if (opts.signal?.aborted) {
    return { stdout: "", stderr: "\u4EFB\u52A1\u5DF2\u53D6\u6D88", exitCode: 130, timedOut: false, aborted: true, durationMs: 0 };
  }
  const baseEnv = opts.minimalEnv ? buildMinimalEnv() : { ...process.env };
  const env = { ...baseEnv, ...opts.env, ...opts.minimalEnv ? {} : { PYTHONIOENCODING: "utf-8" } };
  const { command, args, windowsVerbatimArguments } = invocation(opts.command, opts.args, env);
  return new Promise((resolve6) => {
    let stdout = "", stderr = "", timedOut = false, aborted = false;
    const start = () => spawn(command, args, {
      cwd: opts.cwd,
      env,
      shell: false,
      windowsHide: true,
      windowsVerbatimArguments,
      detached: !windows,
      stdio: ["pipe", "pipe", "pipe"]
    });
    let child;
    try {
      child = start();
    } catch (error) {
      resolve6({ stdout, stderr: String(error), exitCode: 1, timedOut, durationMs: Math.round(performance.now() - started) });
      return;
    }
    const terminate = () => {
      if (!child.pid) return;
      killTree(child.pid, () => child.kill("SIGKILL"));
    };
    const timer = opts.timeoutSec && opts.timeoutSec > 0 ? setTimeout(() => {
      timedOut = true;
      terminate();
    }, opts.timeoutSec * 1e3) : void 0;
    const onAbort = () => {
      aborted = true;
      terminate();
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (err) => {
      stderr += err.message;
    });
    child.stdin.on("error", (err) => {
      if (err.code !== "EPIPE") stderr += err.message;
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      resolve6({
        stdout,
        stderr,
        exitCode: timedOut ? 124 : aborted ? 130 : code ?? 1,
        timedOut,
        aborted,
        durationMs: Math.round(performance.now() - started)
      });
    });
    const isWinClip = windows && basename(command).toLowerCase() === "clip.exe";
    child.stdin.end(opts.stdin ?? "", isWinClip ? "utf16le" : "utf8");
  });
}

// src/core/secrets.ts
var cache = /* @__PURE__ */ new Map();
function backend() {
  return process.platform === "win32" && process.env.M3T_VAULT_BACKEND !== "file" ? "windows-dpapi" : "file-aes-gcm-0600";
}
function checkName(name) {
  if (typeof name !== "string" || !SECRET_NAME.test(name)) throw new Error("Invalid secret name");
}
function validateSecret(name, value) {
  checkName(name);
  if (typeof value !== "string" || !value.trim() || /[\p{Cc}\p{Cs}]/u.test(value) || Buffer.byteLength(value) > 4096) {
    throw new Error("Invalid secret value");
  }
}
function decode(value, size) {
  const bytes = Buffer.from(value, "base64");
  if (!bytes.length || bytes.toString("base64") !== value || size !== void 0 && bytes.length !== size) {
    throw new Error("Invalid vault encoding");
  }
  return bytes;
}
function dpapi(operation, input) {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -AssemblyName System.Security",
    "$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())",
    "$out = [System.Security.Cryptography.ProtectedData]::" + operation + "($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "[Console]::Out.Write([Convert]::ToBase64String($out))"
  ].join("; ");
  const result = spawnSync(
    systemProgram("WindowsPowerShell\\v1.0\\powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      input: input.toString("base64"),
      encoding: "utf8",
      windowsHide: true,
      timeout: 15e3,
      env: {
        SystemRoot: process.env.SystemRoot,
        USERPROFILE: process.env.USERPROFILE,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
        APPDATA: process.env.APPDATA
      }
    }
  );
  if (result.status !== 0 || result.error) throw new Error("Windows DPAPI failed");
  return decode(result.stdout.trim(), operation === "Unprotect" ? 32 : void 0);
}
function fileKey(dir, create) {
  const runtime = join4(dir, "runtime");
  if (create) ensurePrivateDirectory(runtime);
  else checkedPath(runtime, "directory", true);
  const file = join4(runtime, "vault.key");
  if (!checkedPath(file, "file", true)) {
    if (!create) throw new Error("Missing vault key");
    writePrivateAtomic(file, randomBytes(32));
  }
  const key = readFileSync3(file);
  if (key.length !== 32) throw new Error("Invalid vault key");
  return key;
}
function decrypt(dir, serialized) {
  const envelope = JSON.parse(serialized);
  const { version, backend: kind, wrappedKey, iv, tag, ciphertext, updatedAt } = envelope;
  if (version !== 1 || kind !== backend() || typeof updatedAt !== "string") throw new Error("Invalid vault");
  const key = kind === "windows-dpapi" ? dpapi("Unprotect", decode(wrappedKey)) : fileKey(dir, false);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, decode(iv, 12));
    decipher.setAAD(Buffer.from(JSON.stringify([version, kind, updatedAt])));
    decipher.setAuthTag(decode(tag, 16));
    const plain = Buffer.concat([decipher.update(decode(ciphertext)), decipher.final()]);
    const values = JSON.parse(plain.toString("utf8"));
    if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("Invalid vault");
    for (const [name, value] of Object.entries(values)) validateSecret(name, value);
    return values;
  } finally {
    key.fill(0);
  }
}
function readVault(dataDir) {
  const dir = resolve2(dataDir);
  checkedPath(dir, "directory");
  const file = join4(dir, "secrets.vault.json");
  const stat = checkedPath(file, "file", true);
  if (!stat) {
    cache.delete(dir);
    return {};
  }
  const stamp = [backend(), stat.mtimeMs, stat.size, stat.ino, stat.ctimeMs];
  if (backend() === "file-aes-gcm-0600") {
    checkedPath(join4(dir, "runtime"), "directory", true);
    const keyFile = join4(dir, "runtime", "vault.key");
    const key = checkedPath(keyFile, "file", true);
    if (!key) throw new Error("Missing vault key");
    const keyHash = createHash2("sha256").update(readFileSync3(keyFile)).digest("hex");
    stamp.push(key.ino, key.mtimeMs, key.ctimeMs, key.size, keyHash);
  }
  const serialized = readFileSync3(file, "utf8");
  const id = stamp.join(":") + ":" + serialized;
  let entry = cache.get(dir);
  if (entry?.stamp !== id) {
    try {
      entry = { stamp: id, values: decrypt(dir, serialized) };
      cache.set(dir, entry);
    } catch {
      cache.delete(dir);
      throw new Error("Cannot authenticate vault. Check the backend, key and file integrity.");
    }
  }
  for (const value of Object.values(entry.values)) registerRuntimeSecret(value);
  return entry.values;
}
function update(dataDir, name, value) {
  const dir = resolve2(dataDir);
  checkedPath(dir, "directory");
  const lock = join4(dir, "secrets.vault.lock");
  checkedPath(lock);
  return withFileLock(lock, () => {
    const values = { ...readVault(dir) };
    if (value === void 0) {
      if (!Object.hasOwn(values, name)) return false;
      delete values[name];
    } else {
      values[name] = value;
    }
    const kind = backend();
    const key = kind === "windows-dpapi" ? randomBytes(32) : fileKey(dir, true);
    try {
      const wrappedKey = kind === "windows-dpapi" ? dpapi("Protect", key).toString("base64") : void 0;
      const iv = randomBytes(12);
      const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(JSON.stringify([1, kind, updatedAt])));
      const encrypted = Buffer.concat([cipher.update(JSON.stringify(values), "utf8"), cipher.final()]);
      const envelope = {
        version: 1,
        backend: kind,
        wrappedKey,
        iv: iv.toString("base64"),
        tag: cipher.getAuthTag().toString("base64"),
        ciphertext: encrypted.toString("base64"),
        updatedAt
      };
      writePrivateAtomic(join4(dir, "secrets.vault.json"), JSON.stringify(envelope) + "\n");
      cache.delete(dir);
      if (value !== void 0) registerRuntimeSecret(value);
      return true;
    } finally {
      key.fill(0);
    }
  });
}
function resolveSecret(dataDir, envName, env = process.env) {
  checkName(envName);
  return credentialValue(envName, env) ?? readVault(dataDir)[envName];
}
function hasSecret(dataDir, envName, env = process.env) {
  return resolveSecret(dataDir, envName, env) !== void 0;
}
function getSecretSource(dataDir, envName, env = process.env) {
  checkName(envName);
  if (credentialValue(envName, env)) return "env";
  return Object.hasOwn(readVault(dataDir), envName) ? "vault" : "none";
}
function getVaultBackendInfo(dataDir) {
  readVault(dataDir);
  return backend();
}
function setSecret(dataDir, envName, value) {
  validateSecret(envName, value);
  update(dataDir, envName, value);
}
function deleteSecret(dataDir, envName) {
  checkName(envName);
  return update(dataDir, envName);
}

// src/core/store.ts
import { appendFileSync, existsSync, lstatSync as lstatSync2, mkdirSync as mkdirSync3, readFileSync as readFileSync4, rmSync as rmSync4, writeFileSync as writeFileSync3 } from "node:fs";
import { join as join5 } from "node:path";
var validId = (id) => typeof id === "string" && /^[\w-]{1,128}$/.test(id);
var VALID_KINDS = /* @__PURE__ */ new Set(["deepseek_ask", "gpt_worker", "gpt_review", "advisor", "worker", "reviewer"]);
var VALID_STATUSES = /* @__PURE__ */ new Set(["ok", "blocked", "error", "timeout", "clipboard", "suggest"]);
var history = (dir) => join5(dir, "history.jsonl");
var output = (dir, id) => join5(dir, "outputs", id + ".txt");
function checkPath(path) {
  if (lstatSync2(path, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error("\u5386\u53F2\u8BB0\u5F55\u8DEF\u5F84\u4E0D\u5141\u8BB8\u4F7F\u7528\u7B26\u53F7\u94FE\u63A5");
  }
}
function sanitizeRecord(item) {
  if (!item || typeof item !== "object") return null;
  const r = item;
  if (!validId(r.id) || typeof r.ts !== "string" || !Number.isFinite(Date.parse(r.ts))) return null;
  if (typeof r.summary !== "string") return null;
  const kind = VALID_KINDS.has(r.kind) ? r.kind : "gpt_worker";
  const status = VALID_STATUSES.has(r.status) ? r.status : "error";
  const record = {
    id: r.id,
    ts: r.ts,
    kind,
    roleLabel: typeof r.roleLabel === "string" ? r.roleLabel : kind,
    provider: typeof r.provider === "string" ? r.provider : "unknown",
    model: typeof r.model === "string" ? r.model : "unknown",
    status,
    exitCode: typeof r.exitCode === "number" && Number.isFinite(r.exitCode) ? r.exitCode : 0,
    durationMs: typeof r.durationMs === "number" && Number.isFinite(r.durationMs) ? r.durationMs : 0,
    summary: r.summary
  };
  if (r.roleId === "advisor" || r.roleId === "worker" || r.roleId === "reviewer") record.roleId = r.roleId;
  if (typeof r.memberId === "string") record.memberId = r.memberId;
  if (r.adapter === "codex-cli" || r.adapter === "claude-cli" || r.adapter === "gemini-cli" || r.adapter === "openai-chat" || r.adapter === "anthropic-messages" || r.adapter === "clipboard") record.adapter = r.adapter;
  if (r.capabilityMode === "read-only" || r.capabilityMode === "workspace-write" || r.capabilityMode === "suggest" || r.capabilityMode === "clipboard") record.capabilityMode = r.capabilityMode;
  if (Array.isArray(r.fallbackAttempts)) record.fallbackAttempts = r.fallbackAttempts.filter((v) => typeof v === "string");
  if (typeof r.effort === "string") record.effort = r.effort;
  if (typeof r.workdir === "string") record.workdir = r.workdir;
  if (typeof r.sessionId === "string") record.sessionId = r.sessionId;
  if (r.verdict === "PASS" || r.verdict === "BLOCK") record.verdict = r.verdict;
  if (typeof r.round === "number" && Number.isInteger(r.round) && r.round > 0) record.round = r.round;
  if (typeof r.deep === "boolean") record.deep = r.deep;
  if (typeof r.outputFile === "string") record.outputFile = r.outputFile;
  return record;
}
function redactRecordFields(item) {
  const copy = { ...item };
  for (const key of ["summary", "roleLabel", "provider", "model", "memberId", "effort", "sessionId", "workdir", "outputFile"]) {
    if (typeof item[key] === "string") copy[key] = redactSecrets(item[key]);
  }
  if (item.fallbackAttempts) copy.fallbackAttempts = item.fallbackAttempts.map((value) => redactSecrets(value));
  return copy;
}
function readRecords(dir) {
  const file = history(dir);
  checkPath(file);
  if (!existsSync(file)) return [];
  const records = [];
  for (const line of readFileSync4(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const parsed = sanitizeRecord(JSON.parse(line));
      if (parsed) records.push(parsed);
    } catch {
    }
  }
  return records;
}
function listRuns(dataDir, limit = 50, redact = false) {
  return readRecords(dataDir).reverse().sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts)).slice(0, Math.max(0, limit)).map((item) => redact ? redactRecordFields(item) : item);
}
function getRunDetail(dataDir, id, redact = false) {
  if (!validId(id)) return null;
  const record = readRecords(dataDir).find((item) => item.id === id);
  if (!record) return null;
  checkPath(join5(dataDir, "outputs"));
  const file = output(dataDir, id);
  checkPath(file);
  const rawOutput = existsSync(file) ? readFileSync4(file, "utf8") : "";
  const safeRecord = redact ? redactRecordFields(record) : record;
  return {
    ...safeRecord,
    fullOutput: redact ? redactSecrets(rawOutput) : rawOutput
  };
}
function clearHistory(dataDir) {
  withFileLock(join5(dataDir, "history.lock"), () => {
    checkPath(join5(dataDir, "outputs"));
    for (const { id } of readRecords(dataDir)) rmSync4(output(dataDir, id), { force: true });
    rmSync4(history(dataDir), { force: true });
  });
}

// src/core/providers/common.ts
function failure(provider, model, message, timedOut = false) {
  return {
    provider,
    model,
    output: message,
    status: timedOut ? "timeout" : "error",
    exitCode: timedOut ? 124 : 1
  };
}
function mapOpenAiReasoningEffort(effort) {
  if (!effort) return void 0;
  if (effort === "low" || effort === "medium") return effort;
  return "high";
}

// src/core/providers/http.ts
var RESERVED_RELAY_ENVS = /* @__PURE__ */ new Set([
  ...SENSITIVE_ENV_VARS.map((v) => v.toUpperCase()),
  ...BUILTIN_PROVIDERS.map((p) => p.credentialEnv?.toUpperCase()).filter((v) => !!v)
]);
function textContent(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.flatMap((block) => {
    if (typeof block === "string") return [block];
    if (block && (block.type === "text" || block.type === void 0) && typeof block.text === "string") {
      return [block.text];
    }
    return [];
  }).join("\n");
}
async function readLimitedJson(response, limit, signal) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing response body");
  const cancel = () => {
    void reader.cancel().catch(() => {
    });
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    signal?.throwIfAborted();
    if (Number(response.headers.get("content-length")) > limit) throw new Error("Response too large");
    let bytes = 0;
    const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new Error("Response too large");
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks, bytes).toString("utf8").replace(/^\uFEFF/, ""));
  } finally {
    signal?.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}
async function chat(opts) {
  const { provider: p, model, timeoutSec, system, task, signal } = opts;
  const fail = (message, timeout2 = false) => failure(p.id, model, message, timeout2);
  if (signal?.aborted) return fail("API \u8BF7\u6C42\u5DF2\u53D6\u6D88", true);
  if (!p.baseUrl || !["openai-chat", "anthropic-messages"].includes(p.adapter)) return fail("\u65E0\u6548\u7684 API \u914D\u7F6E");
  if (p.source === "local" && p.credentialEnv && RESERVED_RELAY_ENVS.has(p.credentialEnv.trim().toUpperCase())) {
    return fail("\u81EA\u5B9A\u4E49\u4E2D\u8F6C\u7981\u6B62\u8BFB\u53D6\u5185\u7F6E\u5382\u5546\u6216 CLI \u4E13\u5C5E\u51ED\u636E");
  }
  const key = p.credentialEnv ? opts.dataDir ? resolveSecret(opts.dataDir, p.credentialEnv) : credentialValue(p.credentialEnv) : void 0;
  if (!key && p.apiKeyRequired !== false) return fail("\u8BF7\u8BBE\u7F6E " + p.credentialEnv);
  const anthropic = p.adapter === "anthropic-messages";
  const url = p.baseUrl.replace(/\/+$/, "") + (anthropic ? "/v1/messages" : "/chat/completions");
  const headers = { "Content-Type": "application/json" };
  const user = { role: "user", content: task };
  const payload = { model };
  if (anthropic) {
    if (key) headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
    Object.assign(payload, { system, max_tokens: 4096, messages: [user] });
  } else {
    if (key) headers.Authorization = "Bearer " + key;
    payload.messages = [{ role: "system", content: system }, user];
    if (p.supportsEffort && opts.effort) payload.reasoning_effort = mapOpenAiReasoningEffort(opts.effort);
  }
  const timeout = timeoutSec > 0 ? AbortSignal.timeout(Math.ceil(timeoutSec * 1e3)) : void 0;
  const combined = signal && timeout ? AbortSignal.any([signal, timeout]) : signal ?? timeout;
  try {
    if (!validEndpoint(p.baseUrl)) return fail("\u65E0\u6548\u7684 API \u5730\u5740");
    const response = await fetch(url, {
      method: "POST",
      signal: combined,
      redirect: "error",
      headers,
      body: JSON.stringify(payload)
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {
      });
      return fail("API \u8BF7\u6C42\u5931\u8D25\uFF0CHTTP " + response.status);
    }
    const json = await readLimitedJson(response, 8 * 1024 * 1024, combined);
    combined?.throwIfAborted();
    const content = textContent(anthropic ? json?.content : json?.choices?.[0]?.message?.content);
    if (!content.trim()) return fail("API \u6CA1\u6709\u8FD4\u56DE\u6709\u6548\u5185\u5BB9");
    const output2 = redactSecrets(content, p.credentialEnv ? [p.credentialEnv] : []);
    return { provider: p.id, model, status: "ok", exitCode: 0, output: output2 };
  } catch {
    if (signal?.aborted) return fail("API \u8BF7\u6C42\u5DF2\u53D6\u6D88", true);
    return timeout?.aborted ? fail("API \u8BF7\u6C42\u8D85\u65F6", true) : fail("API \u8FDE\u63A5\u5931\u8D25\u6216\u54CD\u5E94\u683C\u5F0F\u9519\u8BEF\uFF0C\u8BF7\u68C0\u67E5\u670D\u52A1\u5730\u5740\u548C\u7F51\u7EDC");
  }
}

// src/core/envprobe.ts
function executable(path) {
  if (!path) return null;
  try {
    const file = resolve3(path);
    if (!statSync2(file).isFile()) return null;
    accessSync(file, constants.X_OK);
    return file;
  } catch {
    return null;
  }
}
function latestBin(root, name) {
  try {
    const binaries = readdirSync(root).flatMap((version) => {
      const file = executable(join6(root, version, name));
      if (!file) return [];
      try {
        return [{ file, time: statSync2(file).mtimeMs }];
      } catch {
        return [];
      }
    });
    return binaries.sort((a, b) => b.time - a.time)[0]?.file ?? null;
  } catch {
    return null;
  }
}
function onPath(name) {
  const names = process.platform === "win32" ? [name + ".cmd", name + ".exe", name] : [name];
  for (const part of (process.env.PATH ?? "").split(delimiter)) {
    const dir = part.trim().replace(/^"|"$/g, "");
    if (!dir) continue;
    for (const file of names) {
      const match = executable(join6(dir, file));
      if (match) return match;
    }
  }
  return null;
}
function findCodexExecutable(customPath) {
  const preferred = executable(customPath) ?? executable(process.env.M3T_CODEX_PATH) ?? executable(process.env.CODEX_BIN);
  if (preferred) return preferred;
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    const installed = latestBin(join6(process.env.LOCALAPPDATA, "OpenAI", "Codex", "bin"), "codex.exe");
    if (installed) return installed;
  }
  if (process.platform === "darwin") {
    const installed = executable("/Applications/Codex.app/Contents/Resources/codex") ?? executable("/Applications/Codex.app/Contents/MacOS/codex") ?? latestBin(join6(homedir2(), "Library", "Application Support", "OpenAI", "Codex", "bin"), "codex");
    if (installed) return installed;
  }
  return executable(join6(homedir2(), ".codex", "bin", "codex")) ?? onPath("codex");
}
function findClaudeExecutable(customPath) {
  const name = process.platform === "win32" ? "claude.exe" : "claude";
  return executable(customPath) ?? executable(process.env.M3T_CLAUDE_PATH) ?? executable(process.env.CLAUDE_BIN) ?? onPath("claude") ?? executable(join6(homedir2(), ".local", "bin", name));
}
function findGeminiExecutable(customPath) {
  const bin = join6(homedir2(), ".local", "bin", "gemini");
  return executable(customPath) ?? executable(process.env.M3T_GEMINI_PATH) ?? executable(process.env.GEMINI_BIN) ?? onPath("gemini") ?? executable(bin) ?? (process.platform === "win32" ? executable(bin + ".cmd") ?? executable(bin + ".exe") : null);
}
function findCliBinaries(dataDir) {
  const paths = localPaths(dataDir);
  return {
    codexPath: findCodexExecutable(paths.codexPath),
    claudePath: findClaudeExecutable(paths.claudePath),
    geminiPath: findGeminiExecutable()
  };
}
function resolveCodexConfigDir(env = process.env) {
  const custom2 = env.CODEX_HOME?.trim();
  return custom2 ? resolve3(custom2) : join6(homedir2(), ".codex");
}
function resolveClaudeConfigDir(env = process.env) {
  const custom2 = env.CLAUDE_CONFIG_DIR?.trim();
  return custom2 ? resolve3(custom2) : join6(homedir2(), ".claude");
}
function resolveGeminiConfigDir(env = process.env) {
  const customRoot = env.GEMINI_CLI_HOME?.trim();
  return customRoot ? join6(resolve3(customRoot), ".gemini") : join6(homedir2(), ".gemini");
}
function cliStatus(dataDir) {
  const codexDir = resolveCodexConfigDir();
  const claudeDir = resolveClaudeConfigDir();
  const geminiDir = resolveGeminiConfigDir();
  return {
    ...findCliBinaries(dataDir),
    codexLoggedIn: existsSync2(join6(codexDir, "auth.json")) || hasSecret(dataDir, "CODEX_API_KEY"),
    // B3 修复：仅依据官方 Claude 订阅凭据文件判断订阅登录态，绝不把独立 ANTHROPIC_API_KEY 混同为 Claude 会员订阅
    claudeLoggedIn: existsSync2(join6(claudeDir, ".credentials.json")),
    geminiLoggedIn: existsSync2(join6(geminiDir, "oauth_creds.json")) || hasSecret(dataDir, "GEMINI_API_KEY")
  };
}
function readJsonFile(filePath) {
  try {
    return JSON.parse(readFileSync5(filePath, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}
var present = (v) => typeof v === "string" && !!v.trim();
function claudeUsesDeepSeek() {
  const env = readJsonFile(join6(resolveClaudeConfigDir(), "settings.json"))?.env;
  return present(env?.ANTHROPIC_BASE_URL) && /deepseek/i.test(env.ANTHROPIC_BASE_URL) && (present(env.ANTHROPIC_AUTH_TOKEN) || present(env.ANTHROPIC_API_KEY) || present(env.DEEPSEEK_API_KEY));
}
function readCodexCachedModels() {
  const models = readJsonFile(join6(resolveCodexConfigDir(), "models_cache.json"))?.models;
  const slugs = /* @__PURE__ */ new Set();
  if (Array.isArray(models)) for (const model of models) {
    const slug = modelSchema.safeParse(model?.slug);
    if (model?.visibility === "list" && slug.success) slugs.add(slug.data);
  }
  return [...slugs];
}
function capabilityMode(adapter, role, readonly = false) {
  if (adapter === "clipboard") return "clipboard";
  if (role !== "worker") return "read-only";
  if (adapter === "codex-cli") return readonly ? "read-only" : "workspace-write";
  return "suggest";
}
function probeEnvironment(config, dataDir, providers = loadProviderCatalog(dataDir)) {
  const vaultBackend = getVaultBackendInfo(dataDir);
  const cli = cliStatus(dataDir);
  const { codexPath, claudePath, geminiPath, codexLoggedIn, claudeLoggedIn, geminiLoggedIn } = cli;
  const codexCachedModels = readCodexCachedModels();
  const usesDeepSeek = config.members.some((m) => m.providerId === "claude-code" && /^deepseek/i.test(m.model)) && claudeUsesDeepSeek();
  const detectedCredentials = {};
  const secretSources = {};
  for (const { credentialEnv } of providers) {
    if (!credentialEnv) continue;
    secretSources[credentialEnv] = getSecretSource(dataDir, credentialEnv);
    detectedCredentials[credentialEnv] = secretSources[credentialEnv] !== "none";
  }
  function probe(m, p) {
    const adapter = p?.adapter ?? "openai-chat";
    const credentialEnv = p?.credentialEnv ?? null;
    const credentialSet = !!credentialEnv && detectedCredentials[credentialEnv] === true;
    const detectedPath = adapter === "codex-cli" ? codexPath : adapter === "claude-cli" ? claudePath : adapter === "gemini-cli" ? geminiPath : null;
    const info = {
      memberId: m.id,
      name: m.name,
      providerId: m.providerId,
      adapter,
      enabled: m.enabled,
      detectedPath,
      credentialEnv,
      credentialSet,
      capabilities: p?.capabilities ?? [],
      availableModels: [.../* @__PURE__ */ new Set([
        m.model,
        ...m.apiModel ? [m.apiModel] : [],
        ...adapter === "codex-cli" ? codexCachedModels : [],
        ...p?.modelSuggestions ?? []
      ])]
    };
    function result(status, detail, fixHint = null) {
      return { ...info, available: status !== "missing", status, detail, fixHint };
    }
    if (!m.enabled) return result("missing", "\u6210\u5458\u5DF2\u505C\u7528", "\u5728\u9762\u677F\u4E2D\u542F\u7528\u6210\u5458");
    if (!p) return result("missing", "\u627E\u4E0D\u5230\u5382\u5546", "\u68C0\u67E5 providers.local.json \u6216\u91CD\u65B0\u9009\u62E9\u5382\u5546");
    switch (adapter) {
      case "codex-cli":
        if (!codexPath) return result("missing", "\u672A\u627E\u5230 Codex CLI", "\u5B89\u88C5 Codex \u6216\u8BBE\u7F6E M3T_CODEX_PATH");
        return codexLoggedIn ? result("ready", "\u5DF2\u53D1\u73B0 Codex \u548C\u672C\u5730\u767B\u5F55\u4FE1\u606F") : result("degraded", "\u5DF2\u53D1\u73B0 Codex\uFF0C\u5C1A\u672A\u786E\u8BA4\u767B\u5F55\u72B6\u6001", "\u8FD0\u884C codex login \u5E76\u6267\u884C\u8FDE\u901A\u6027\u68C0\u6D4B");
      case "gemini-cli":
        if (!geminiPath) return result("missing", "\u672A\u627E\u5230 Gemini CLI", "\u5B89\u88C5 Gemini CLI \u6216\u8BBE\u7F6E M3T_GEMINI_PATH");
        return geminiLoggedIn ? result("ready", "\u5DF2\u53D1\u73B0 Gemini CLI \u548C\u672C\u5730\u767B\u5F55\u4FE1\u606F") : result("degraded", "\u5C1A\u672A\u786E\u8BA4 Gemini \u767B\u5F55\u72B6\u6001", "\u8FD0\u884C gemini \u767B\u5F55");
      case "claude-cli":
        if (!claudePath) return result("missing", "\u672A\u627E\u5230 Claude CLI", "\u5B89\u88C5 Claude \u6216\u8BBE\u7F6E M3T_CLAUDE_PATH");
        if (/^deepseek/i.test(m.model)) {
          return usesDeepSeek ? result("ready", "Claude \u5DF2\u914D\u7F6E DeepSeek") : result("missing", "Claude \u672A\u914D\u7F6E DeepSeek", "\u8BF7\u68C0\u67E5 Claude \u7684 DeepSeek \u5730\u5740\u548C\u51ED\u636E");
        }
        return claudeLoggedIn ? result("ready", "\u5DF2\u53D1\u73B0 Claude CLI \u548C\u672C\u5730\u767B\u5F55\u4FE1\u606F") : result("degraded", "\u5C1A\u672A\u786E\u8BA4 Claude \u767B\u5F55\u72B6\u6001", "\u8FD0\u884C claude auth login");
      case "clipboard":
        return result("degraded", "\u9700\u624B\u52A8\u8F6C\u4EA4\u63D0\u95EE\u5305");
      default:
        if (p.apiKeyRequired === false) return result("ready", "\u65E0\u9700\u51ED\u636E\uFF0C\u8BF7\u901A\u8FC7\u81EA\u68C0\u786E\u8BA4\u670D\u52A1\u5DF2\u542F\u52A8");
        return credentialSet ? result("ready", "\u5DF2\u68C0\u6D4B\u5230\u51ED\u636E") : result("missing", "\u7F3A\u5C11\u51ED\u636E", "\u8BF7\u8BBE\u7F6E " + credentialEnv);
    }
  }
  const members = config.members.map((m) => probe(m, providers.find((p) => p.id === m.providerId)));
  function resolveRole(roleId) {
    const { candidates } = config.roles[roleId];
    const active = candidates.map((id) => members.find((m) => m.memberId === id)).find((p) => p?.available);
    const mode = active ? capabilityMode(active.adapter, roleId) : "unavailable";
    const degraded = mode === "suggest" || active?.status === "degraded" || active?.memberId !== candidates[0];
    return {
      roleId,
      candidates: [...candidates],
      activeMemberId: active?.memberId ?? null,
      activeMemberName: active?.name ?? null,
      activeProviderId: active?.providerId ?? null,
      activeModel: config.members.find((m) => m.id === active?.memberId)?.model ?? null,
      capabilityMode: mode,
      status: !active ? "missing" : degraded ? "degraded" : "ready",
      detail: mode === "suggest" ? "\u4EC5\u63D0\u4F9B\u5EFA\u8BAE\uFF0C\u65E0\u6CD5\u4FEE\u6539\u5DE5\u4F5C\u533A" : active?.detail ?? "\u6CA1\u6709\u53EF\u7528\u7684\u5019\u9009\u6210\u5458"
    };
  }
  return {
    platform: process.platform,
    nodeVersion: process.version,
    dataDir,
    configPath: join6(dataDir, "config.json"),
    localProvidersPath: join6(dataDir, "providers.local.json"),
    ...cli,
    secretSources,
    vaultBackend,
    claudeUsesDeepSeek: usesDeepSeek,
    codexCachedModels,
    members,
    detectedCredentials,
    roles: { advisor: resolveRole("advisor"), worker: resolveRole("worker"), reviewer: resolveRole("reviewer") }
  };
}
var services = [
  { providerId: "ollama", label: "Ollama", baseUrl: "http://127.0.0.1:11434/v1" },
  { providerId: "lmstudio", label: "LM Studio", baseUrl: "http://127.0.0.1:1234/v1" }
];
async function discoverLocalSubscriptions(dataDir, config, providers = loadProviderCatalog(dataDir)) {
  const cli = cliStatus(dataDir);
  const members = new Set(config.members.map((m) => m.providerId));
  const paths = {
    "codex-cli": [cli.codexPath, cli.codexLoggedIn],
    "claude-cli": [cli.claudePath, cli.claudeLoggedIn],
    "gemini-cli": [cli.geminiPath, cli.geminiLoggedIn]
  };
  const cliSubscriptions = providers.flatMap((p) => {
    if (p.adapter !== "codex-cli" && p.adapter !== "claude-cli" && p.adapter !== "gemini-cli") return [];
    const [detectedPath, loggedIn] = paths[p.adapter];
    const alreadyInMembers = p.id === "claude-code" ? config.members.some((m) => m.providerId === "claude-code" && !/^deepseek/i.test(m.model)) : members.has(p.id);
    return [{
      providerId: p.id,
      label: p.label,
      installed: !!detectedPath,
      loggedIn,
      detectedPath,
      loginCommand: p.loginCommand,
      alreadyInMembers
    }];
  });
  const configuredCodingPlans = providers.flatMap((p) => p.category === "subscription" && p.credentialEnv ? [{
    providerId: p.id,
    label: p.label,
    credentialEnv: p.credentialEnv,
    source: getSecretSource(dataDir, p.credentialEnv),
    alreadyInMembers: members.has(p.id)
  }] : []);
  const localServices = await Promise.all(services.map(async (service) => {
    const info = { ...service, alreadyInMembers: members.has(service.providerId) };
    try {
      const signal = AbortSignal.timeout(400);
      const response = await fetch(service.baseUrl + "/models", { signal, redirect: "error", credentials: "omit" });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {
        });
        throw new Error("Service unavailable");
      }
      const json = await readLimitedJson(response, 64 * 1024, signal);
      if (!Array.isArray(json?.data)) throw new Error("Invalid model list");
      const models = json.data.flatMap((item) => {
        const model = modelSchema.safeParse(item?.id);
        return model.success ? [model.data] : [];
      });
      return { ...info, reachable: true, models: [...new Set(models)] };
    } catch {
      return { ...info, reachable: false, models: [] };
    }
  }));
  return { scannedAt: (/* @__PURE__ */ new Date()).toISOString(), cliSubscriptions, localServices, configuredCodingPlans };
}

// src/core/cli-login.ts
var cliLoginProvider = external_exports.enum(["codex-cli", "claude-code", "gemini-cli"]);
var CliLoginBusyError = class extends Error {
};
var authHosts = /* @__PURE__ */ new Set([
  "auth.openai.com",
  "chatgpt.com",
  "claude.ai",
  "claude.com",
  "platform.claude.com",
  "console.anthropic.com",
  "accounts.google.com"
]);
var terminalMessage = "\u5DF2\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6253\u5F00 Gemini CLI\uFF0C\u8BF7\u5728\u7EC8\u7AEF\u5185\u8F93\u5165 /auth \u767B\u5F55\uFF08\u4E2A\u4EBA\u8D26\u53F7\u66F4\u63A8\u8350\u76F4\u63A5\u914D\u7F6E GEMINI_API_KEY\uFF09\u3002";
var launchError = "\u65E0\u6CD5\u542F\u52A8\u767B\u5F55\uFF0C\u8BF7\u68C0\u67E5\u5B98\u65B9 CLI \u662F\u5426\u5DF2\u5B89\u88C5\u5E76\u53EF\u8FD0\u884C\u3002";
var windows2 = process.platform === "win32";
function verificationUrl(output2, atLimit, ended = false) {
  const clean = stripVTControlCharacters(output2);
  const lastNl = clean.lastIndexOf("\n");
  const text = ended && !atLimit ? clean : lastNl >= 0 ? clean.slice(0, lastNl + 1) : "";
  if (!text) return void 0;
  for (const match of text.matchAll(/(?:^|[\s(<"'])(https:\/\/[^\s<>"']+)/g)) {
    if (atLimit && match.index + match[0].length === text.length) continue;
    const candidate = match[1].replace(/[).,]+$/, "");
    if (!/^https:\/\/[a-z0-9.-]+\//i.test(candidate) || /[\\#\x00-\x1f]/.test(candidate)) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol !== "https:" || !authHosts.has(url.hostname) || url.username || url.password || url.port) continue;
      if (!/\/(?:oauth2?|auth|authorize|login|signin|activate|verify|device(?:auth)?)(?:\/|$)/i.test(url.pathname)) continue;
      if ([...url.searchParams].some(([k, v]) => /^code$/i.test(k) ? v !== "true" : /^(?:code_verifier|password|.*token|.*secret|(?:api[_-]?)?key)$/i.test(k))) continue;
      if (safeSetting(candidate) && safeSetting(decodeURIComponent(candidate))) return candidate;
    } catch {
    }
  }
}
function captureOutput(child) {
  let remaining = 16 * 1024;
  const output2 = { stdout: "", stderr: "" };
  const ended = { stdout: false, stderr: false };
  for (const name of ["stdout", "stderr"]) {
    const decoder = new StringDecoder("utf8");
    child[name]?.on("data", (data) => {
      if (!remaining) return;
      const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
      output2[name] += decoder.write(chunk.subarray(0, remaining));
      remaining = Math.max(0, remaining - chunk.length);
    });
    child[name]?.on("end", () => {
      ended[name] = true;
    });
  }
  return () => verificationUrl(output2.stdout, !remaining, ended.stdout) ?? verificationUrl(output2.stderr, !remaining, ended.stderr);
}
function launch(providerId2, bin, spawnFn) {
  if (!isAbsolute(bin) || windows2 && /["%!\x00-\x1f^&|<>]/.test(bin)) throw new Error(launchError);
  const env = buildMinimalEnv();
  for (const key of ["HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PATHEXT", "XDG_CONFIG_HOME", "TERM"]) {
    if (process.env[key] !== void 0) env[key] = process.env[key];
  }
  if (windows2) env.COMSPEC = systemProgram("cmd.exe");
  if (providerId2 === "codex-cli" && process.env.CODEX_HOME?.trim()) env.CODEX_HOME = resolve4(process.env.CODEX_HOME.trim());
  if (providerId2 === "claude-code" && process.env.CLAUDE_CONFIG_DIR?.trim()) env.CLAUDE_CONFIG_DIR = resolve4(process.env.CLAUDE_CONFIG_DIR.trim());
  const options = { shell: false, cwd: homedir3(), env, detached: !windows2 };
  if (providerId2 === "gemini-cli") {
    if (process.env.GEMINI_CLI_HOME?.trim()) env.GEMINI_CLI_HOME = resolve4(process.env.GEMINI_CLI_HOME.trim());
    options.stdio = "ignore";
    if (windows2) {
      env.M3T_LOGIN_BIN = bin;
      return spawnFn(
        systemProgram("cmd.exe"),
        ["/d", "/v:off", "/c", 'start "Gemini CLI Login" /wait "%M3T_LOGIN_BIN%"'],
        { ...options, windowsVerbatimArguments: true, windowsHide: false }
      );
    }
    if (process.platform === "darwin") return spawnFn("/usr/bin/open", ["-a", "Terminal", "--", bin], options);
    return spawnFn("x-terminal-emulator", ["-e", bin], options);
  }
  options.stdio = ["ignore", "pipe", "pipe"];
  options.windowsHide = true;
  const args = providerId2 === "codex-cli" ? ["login"] : ["auth", "login"];
  return windows2 && /\.(cmd|bat)$/i.test(bin) ? spawnFn(systemProgram("cmd.exe"), ["/d", "/c", bin, ...args], options) : spawnFn(bin, args, options);
}
function createCliLoginManager(dataDir, opts = {}) {
  let status = { status: "idle", providerId: null, startedAt: null, finishedAt: null, message: "" };
  let active;
  let disposed = false;
  const children = /* @__PURE__ */ new Set();
  function getStatus() {
    const url = active?.readUrl();
    return url ? { ...status, verificationUrl: url } : { ...status };
  }
  function terminate(child) {
    if (!children.delete(child)) return;
    const kill = () => {
      try {
        child.kill("SIGKILL");
      } catch {
      }
    };
    if (child.pid && !opts.spawnFn) killTree(child.pid, kill);
    else kill();
  }
  async function start(id) {
    const parsed = cliLoginProvider.safeParse(id);
    if (!parsed.success) throw new Error("\u4EC5\u652F\u6301\u5B98\u65B9 Codex\u3001Claude \u548C Gemini CLI \u767B\u5F55\u3002");
    if (disposed) throw new Error("\u767B\u5F55\u7BA1\u7406\u5668\u5DF2\u5173\u95ED\u3002");
    const providerId2 = parsed.data;
    if (status.status === "running") {
      if (status.providerId === providerId2) return getStatus();
      throw new CliLoginBusyError("\u5176\u4ED6 CLI \u6B63\u5728\u767B\u5F55\uFF0C\u8BF7\u7B49\u5F85\u672C\u6B21\u767B\u5F55\u7ED3\u675F\u3002");
    }
    const terminal = providerId2 === "gemini-cli";
    const attempt = {
      status: "running",
      providerId: providerId2,
      startedAt: (/* @__PURE__ */ new Date()).toISOString(),
      finishedAt: null,
      message: terminal ? "\u6B63\u5728\u6253\u5F00 Gemini CLI\u2026" : providerId2 === "claude-code" ? "\u8BF7\u5728\u6D4F\u89C8\u5668\u4E2D\u5B8C\u6210\u767B\u5F55\u3002\u5982\u9700\u624B\u52A8\u7C98\u8D34\u6388\u6743\u7801\uFF0C\u8BF7\u5728\u7EC8\u7AEF\u8FD0\u884C claude auth login\u3002" : "\u8BF7\u5728\u6D4F\u89C8\u5668\u4E2D\u5B8C\u6210\u5B98\u65B9 CLI \u767B\u5F55\u3002"
    };
    status = attempt;
    let child;
    try {
      const bins = (opts.findBinaries ?? findCliBinaries)(dataDir);
      const bin = providerId2 === "codex-cli" ? bins.codexPath : terminal ? bins.geminiPath : bins.claudePath;
      if (!bin) throw new Error(launchError);
      child = launch(providerId2, bin, opts.spawnFn ?? spawn2);
    } catch {
      status = { ...attempt, status: "failed", finishedAt: (/* @__PURE__ */ new Date()).toISOString(), message: launchError };
      return getStatus();
    }
    children.add(child);
    return new Promise((resolve6) => {
      const finish = (result, message) => {
        const launcherFailed = attempt.status === "opened_terminal" && result === "failed";
        if (status !== attempt || attempt.status !== "running" && !launcherFailed) return;
        clearTimeout(timer);
        active = void 0;
        attempt.status = result;
        attempt.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
        attempt.message = message;
        resolve6(getStatus());
      };
      const timer = setTimeout(() => {
        finish("failed", "\u767B\u5F55\u8D85\u65F6\uFF0C\u8BF7\u91CD\u8BD5\u3002");
        terminate(child);
      }, opts.timeoutMs ?? 18e4);
      active = {
        cancel: () => finish("failed", "\u9762\u677F\u5DF2\u5173\u95ED\uFF0C\u767B\u5F55\u5DF2\u53D6\u6D88\u3002"),
        readUrl: terminal ? () => void 0 : captureOutput(child)
      };
      const onError = () => {
        finish("failed", launchError);
        terminate(child);
      };
      child.on("error", onError);
      child.stdout?.on("error", onError);
      child.stderr?.on("error", onError);
      child.once("spawn", () => {
        if (terminal) finish("opened_terminal", terminalMessage);
        else resolve6(getStatus());
      });
      const onExit = (code) => {
        children.delete(child);
        if (code !== 0) finish("failed", "\u767B\u5F55\u5931\u8D25\uFF0C\u8BF7\u5728\u672C\u5730\u7EC8\u7AEF\u68C0\u67E5 CLI \u767B\u5F55\u72B6\u6001\u3002");
        else if (terminal) finish("opened_terminal", terminalMessage);
        else finish("succeeded", "\u767B\u5F55\u6210\u529F\u3002");
      };
      child.once("exit", onExit);
      child.once("close", onExit);
    });
  }
  function dispose() {
    disposed = true;
    active?.cancel();
    for (const child of children) terminate(child);
  }
  return { start, getStatus, dispose };
}

// src/core/providers/engine.ts
import { tmpdir as tmpdir2 } from "node:os";

// src/core/providers/cli.ts
import { existsSync as existsSync3, mkdtempSync, readFileSync as readFileSync6, rmSync as rmSync5, writeFileSync as writeFileSync4 } from "node:fs";
import { homedir as homedir4, tmpdir } from "node:os";
import { join as join7, resolve as resolve5 } from "node:path";
var validSession = /^[\w][\w.-]{0,127}$/;
var childKeys = [
  "PATH",
  "HOME",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "SystemRoot",
  "WINDIR",
  "COMSPEC",
  "PATHEXT",
  "TEMP",
  "TMP",
  "TMPDIR",
  "USER",
  "USERNAME",
  "LANG",
  "LC_ALL",
  "TERM",
  "XDG_CONFIG_HOME",
  "XDG_RUNTIME_DIR",
  "HTTPS_PROXY",
  "HTTP_PROXY",
  "NO_PROXY",
  "https_proxy",
  "http_proxy",
  "no_proxy",
  "SSL_CERT_FILE",
  "NODE_EXTRA_CA_CERTS"
];
function buildChildEnv(allowedSecretKeys, extra = {}) {
  const env = { PYTHONIOENCODING: "utf-8" };
  for (const name of [...childKeys, ...allowedSecretKeys]) {
    const value = process.env[name];
    if (value !== void 0) env[name] = value;
  }
  for (const [name, value] of Object.entries(extra)) {
    if ((SENSITIVE_ENV_VARS.includes(name.toUpperCase()) || /_(?:KEY|TOKEN|SECRET|PASSWORD)$/i.test(name)) && !allowedSecretKeys.includes(name)) continue;
    env[name] = value;
  }
  return env;
}
function cliEnv(dataDir, keys, extra = {}) {
  const env = buildChildEnv(keys, extra);
  if (dataDir) for (const name of keys) {
    const value = resolveSecret(dataDir, name);
    if (value) env[name] = value;
  }
  return env;
}
function extractCodexSessionId(jsonl) {
  for (const line of jsonl.split(/\r?\n/)) {
    let id;
    try {
      const event = JSON.parse(line);
      id = event.thread_id ?? event.session_id ?? event.sessionId ?? event.SESSION_ID ?? (event.type === "session_meta" ? event.payload?.id : void 0);
    } catch {
      id = line.match(/^\s*SESSION_ID\s*[:=]\s*([\w.-]+)\s*$/i)?.[1];
    }
    if (typeof id === "string" && validSession.test(id)) return id;
  }
  return null;
}
function lastMessage(jsonl) {
  let text = "";
  for (const line of jsonl.split(/\r?\n/)) {
    try {
      const event = JSON.parse(line);
      if (event.type === "item.completed" && event.item?.type === "agent_message" && typeof event.item.text === "string") {
        text = event.item.text;
      }
    } catch {
    }
  }
  return text;
}
function hasCodexSelfMcpConfig(env = process.env) {
  if (env.M3T_HOST?.trim().toLowerCase() !== "codex") return false;
  const codexHome = env.CODEX_HOME?.trim() || join7(homedir4(), ".codex");
  const configPath = join7(codexHome, "config.toml");
  if (!existsSync3(configPath)) return false;
  try {
    const raw = readFileSync6(configPath, "utf8");
    return /^\s*\[\s*mcp_servers\s*\.\s*(?:"multi-model-team"|'multi-model-team'|multi-model-team)\s*\]/m.test(raw);
  } catch {
    return false;
  }
}
function buildCodexArgs(call, outputFile) {
  if (call.resumeSessionId !== void 0 && call.worktree) {
    throw new Error("resumeSessionId \u548C worktree \u4E0D\u80FD\u540C\u65F6\u6307\u5B9A");
  }
  const sandbox = call.readonly || call.review || call.health ? "read-only" : "workspace-write";
  const args = ["exec", "-s", sandbox];
  if (call.review) {
    const { base, commit } = call.review;
    if (base && commit) throw new Error("base \u548C commit \u4E0D\u80FD\u540C\u65F6\u6307\u5B9A");
    if (base && !/^[\w][\w./@+-]*$/.test(base)) throw new Error("\u65E0\u6548\u7684\u57FA\u51C6\u5206\u652F");
    if (commit && !/^[a-f0-9]{4,64}$/i.test(commit)) throw new Error("\u65E0\u6548\u7684\u63D0\u4EA4\u54C8\u5E0C");
    args.push("review", ...base ? ["--base", base] : commit ? ["--commit", commit] : ["--uncommitted"]);
  } else if (call.resumeSessionId !== void 0) {
    if (!validSession.test(call.resumeSessionId) || redactSecrets(call.resumeSessionId) !== call.resumeSessionId) {
      throw new Error("\u65E0\u6548\u7684\u4F1A\u8BDD ID");
    }
    args.push("resume", call.resumeSessionId);
  }
  if (call.worktree) args.push("--worktree");
  if (call.skipGitCheck) args.push("--skip-git-repo-check");
  if (call.health) args.push("--ephemeral");
  args.push(
    "-m",
    modelSchema.parse(call.model),
    "-c",
    "model_reasoning_effort=" + effortSchema.parse(call.effort),
    "-c",
    'approval_policy="never"',
    ...call.disableSelfMcp ? ["-c", "mcp_servers.multi-model-team.enabled=false"] : [],
    "--json"
  );
  if (outputFile) args.push("-o", outputFile);
  args.push("-");
  return args;
}
async function codex(call) {
  const { command, cwd, model, prompt, timeoutSec, signal } = call;
  const temp = call.health ? void 0 : mkdtempSync(join7(tmpdir(), "m3t-"));
  const outputFile = temp && join7(temp, "result.txt");
  try {
    const disableSelfMcp = call.disableSelfMcp ?? hasCodexSelfMcpConfig();
    const args = buildCodexArgs({ ...call, disableSelfMcp }, outputFile);
    const parentDepth = Number.parseInt(process.env.M3T_DEPTH ?? "0", 10);
    const nextDepth = Number.isFinite(parentDepth) && parentDepth >= 0 ? parentDepth + 1 : 1;
    const result = await runSubprocess({
      command,
      args,
      cwd,
      stdin: prompt,
      timeoutSec,
      signal,
      minimalEnv: true,
      env: cliEnv(call.dataDir, ["CODEX_API_KEY", "OPENAI_API_KEY"], {
        M3T_DEPTH: String(nextDepth),
        M3T_CHILD: "1",
        ...process.env.CODEX_HOME?.trim() && { CODEX_HOME: resolve5(process.env.CODEX_HOME.trim()) }
      })
    });
    const sessionId = extractCodexSessionId(result.stdout) ?? call.resumeSessionId;
    if (result.aborted) return { ...failure("codex", model, "Codex \u6267\u884C\u5DF2\u53D6\u6D88", true), sessionId };
    if (result.timedOut) return { ...failure("codex", model, "Codex \u6267\u884C\u8D85\u65F6", true), sessionId };
    if (result.exitCode !== 0) {
      return {
        ...failure("codex", model, result.stderr.trim() || "Codex \u6267\u884C\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u767B\u5F55\u3001\u6A21\u578B\u4E0E\u6743\u9650"),
        sessionId,
        exitCode: result.exitCode
      };
    }
    let output2 = "";
    if (outputFile) {
      try {
        output2 = readFileSync6(outputFile, "utf8").trim();
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    output2 ||= lastMessage(result.stdout);
    if (!output2) return { ...failure("codex", model, "Codex \u672A\u8FD4\u56DE\u6700\u7EC8\u56DE\u6267"), sessionId };
    return { provider: "codex", model, status: "ok", exitCode: 0, output: output2, sessionId };
  } finally {
    if (temp) rmSync5(temp, { recursive: true, force: true });
  }
}
function resolveClipboardCommands() {
  if (process.platform === "win32") {
    return [[systemProgram("clip.exe")]];
  }
  if (process.platform === "darwin") {
    return [["/usr/bin/pbcopy"]];
  }
  const linuxCandidates = [];
  if (existsSync3("/usr/bin/wl-copy")) linuxCandidates.push(["/usr/bin/wl-copy"]);
  if (existsSync3("/usr/bin/xclip")) linuxCandidates.push(["/usr/bin/xclip", "-selection", "clipboard"]);
  return linuxCandidates;
}
async function copyPacket(packet, signal, timeoutSec = 5) {
  const effectiveTimeout = timeoutSec > 0 ? Math.min(5, timeoutSec) : 5;
  for (const [command, ...args] of resolveClipboardCommands()) {
    if (signal?.aborted) return false;
    try {
      const result = await runSubprocess({
        command,
        args,
        stdin: packet,
        timeoutSec: effectiveTimeout,
        minimalEnv: true,
        signal
      });
      if (result.exitCode === 0) return true;
      if (result.timedOut) return false;
    } catch {
    }
  }
  return false;
}
function isModelUnsupportedError(text) {
  return /model_not_found|model\s+not\s+exist|\bmodel\b[^\r\n]{0,80}\b(?:does not exist|not found|not supported|is unsupported|unsupported|unknown)|(?:unknown|unsupported)\s+model|supported\s+(?:api\s+)?model\s+names/i.test(text);
}
async function claude(call) {
  const { command, cwd, system, task, timeoutSec, signal, health, apiModel } = call;
  const start = Date.now();
  let model = call.model;
  while (true) {
    const remaining = timeoutSec > 0 ? timeoutSec - (Date.now() - start) / 1e3 : 0;
    if (timeoutSec > 0 && remaining <= 0) return failure("claude-code", model, "Claude \u8BF7\u6C42\u8D85\u65F6", true);
    const args = [
      "-p",
      "--safe-mode",
      "--tools",
      cwd && !health ? "Read,Glob,Grep" : "",
      "--disallowedTools",
      "Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch",
      "--append-system-prompt",
      system,
      "--model",
      modelSchema.parse(model)
    ];
    if (health) args.push("--effort", "low", "--no-session-persistence");
    const deepseek = /^deepseek/i.test(call.model);
    const keys = deepseek ? ["DEEPSEEK_API_KEY"] : [];
    const result = await runSubprocess({
      command,
      args,
      stdin: task,
      cwd,
      timeoutSec: remaining,
      signal,
      minimalEnv: true,
      env: cliEnv(call.dataDir, keys, {
        ...process.env.CLAUDE_CONFIG_DIR?.trim() && { CLAUDE_CONFIG_DIR: resolve5(process.env.CLAUDE_CONFIG_DIR.trim()) }
      })
    });
    if (result.aborted || result.timedOut) {
      return failure("claude-code", model, result.aborted ? "Claude \u8BF7\u6C42\u5DF2\u53D6\u6D88" : "Claude \u8BF7\u6C42\u8D85\u65F6", true);
    }
    if (result.exitCode === 0 && result.stdout.trim()) {
      return { provider: "claude-code", model, status: "ok", exitCode: 0, output: result.stdout.trim() };
    }
    if (result.exitCode !== 0 && apiModel && model !== apiModel && isModelUnsupportedError(result.stderr + "\n" + result.stdout)) {
      model = apiModel;
      continue;
    }
    return {
      ...failure("claude-code", model, result.stderr.trim() || "Claude \u6CA1\u6709\u8FD4\u56DE\u6709\u6548\u5185\u5BB9"),
      exitCode: result.exitCode || 1
    };
  }
}
async function gemini(call) {
  const { command, cwd, timeoutSec, signal } = call;
  const model = modelSchema.parse(call.model);
  const fail = (message, timedOut = false) => failure("gemini-cli", model, redactSecrets(message), timedOut);
  if (signal?.aborted) return fail("Gemini \u8BF7\u6C42\u5DF2\u53D6\u6D88", true);
  const temp = mkdtempSync(join7(tmpdir(), "m3t-gemini-"));
  try {
    const settings = join7(temp, "settings.json");
    writeFileSync4(settings, JSON.stringify({
      tools: { core: ["read_file", "list_directory", "glob", "search_file_content"] },
      admin: { mcp: { enabled: false }, extensions: { enabled: false }, skills: { enabled: false } },
      hooksConfig: { enabled: false },
      security: { disableYoloMode: true },
      advanced: { ignoreLocalEnv: true }
    }), { flag: "wx", mode: 384 });
    const result = await runSubprocess({
      command,
      args: ["-m", model, "--output-format", "json"],
      stdin: call.prompt,
      cwd: cwd ?? temp,
      timeoutSec,
      signal,
      minimalEnv: true,
      env: cliEnv(call.dataDir, ["GEMINI_API_KEY"], {
        GEMINI_CLI_SYSTEM_SETTINGS_PATH: settings,
        ...process.env.GEMINI_CLI_HOME?.trim() && { GEMINI_CLI_HOME: resolve5(process.env.GEMINI_CLI_HOME.trim()) }
      })
    });
    if (result.aborted || signal?.aborted) return fail("Gemini \u8BF7\u6C42\u5DF2\u53D6\u6D88", true);
    if (result.timedOut) return fail("Gemini \u8BF7\u6C42\u8D85\u65F6", true);
    if (result.exitCode !== 0) return { ...fail(result.stderr.trim() || "Gemini \u6267\u884C\u5931\u8D25"), exitCode: result.exitCode };
    let output2 = result.stdout.trim();
    try {
      const parsed = JSON.parse(output2);
      output2 = typeof parsed?.response === "string" ? parsed.response.trim() : "";
    } catch {
    }
    if (!output2) return fail("Gemini \u6CA1\u6709\u8FD4\u56DE\u6709\u6548\u5185\u5BB9");
    return { provider: "gemini-cli", model, status: "ok", exitCode: 0, output: redactSecrets(output2) };
  } finally {
    rmSync5(temp, { recursive: true, force: true });
  }
}

// src/core/providers/review.ts
var LIMIT = 120 * 1024;

// src/core/providers/engine.ts
async function invokeMember(call) {
  const { member: member2, probe, provider, role, model, effort, timeoutSec, signal, cwd, worker, health, system, task } = call;
  const command = probe.detectedPath;
  const dataDir = call.dataDir;
  const fail = (message, timeout = false) => failure(provider.id, model, message, timeout);
  if (signal?.aborted) return fail("\u4EFB\u52A1\u5DF2\u53D6\u6D88", true);
  if (!probe.available) return fail(probe.detail);
  switch (provider.adapter) {
    case "codex-cli": {
      if (!command) return fail("\u672A\u627E\u5230 Codex CLI");
      return codex({
        dataDir,
        command,
        cwd: cwd ?? tmpdir2(),
        prompt: worker ? task : [system, task].filter(Boolean).join("\n"),
        model,
        effort: effort ?? "high",
        timeoutSec,
        signal,
        health,
        readonly: role !== "worker" || worker?.readonly || health,
        skipGitCheck: health || !cwd || worker?.skipGitCheck,
        resumeSessionId: worker?.resumeSessionId,
        worktree: worker?.worktree
      });
    }
    case "claude-cli":
      if (!command) return fail("\u672A\u627E\u5230 Claude CLI");
      return claude({
        command,
        dataDir,
        model,
        apiModel: member2.apiModel,
        cwd: role === "reviewer" ? void 0 : cwd,
        system,
        task,
        timeoutSec,
        signal,
        health
      });
    case "gemini-cli":
      if (!command) return fail("\u672A\u627E\u5230 Gemini CLI");
      return gemini({
        command,
        dataDir,
        model,
        cwd: role === "reviewer" || health ? void 0 : cwd,
        prompt: [system, task].filter(Boolean).join("\n"),
        timeoutSec,
        signal
      });
    case "clipboard": {
      if (health) return fail("\u526A\u8D34\u677F\u63A5\u529B\u65E0\u6CD5\u8FDB\u884C\u5B9E\u65F6\u8FDE\u901A\u68C0\u6D4B");
      const packet = redactSecrets([
        "\u3010\u63D0\u95EE\u5305\u3011",
        "\u5C97\u4F4D\uFF1A" + role,
        "\u6A21\u578B\uFF1A" + model,
        system,
        cwd && "\u5DE5\u4F5C\u76EE\u5F55\uFF08\u8BF7\u53E6\u9644\u6240\u9700\u4EE3\u7801\uFF09\uFF1A" + cwd,
        "\u4EFB\u52A1\uFF1A\n" + task
      ].filter(Boolean).join("\n"));
      const copied = await copyPacket(packet, signal, timeoutSec);
      if (signal?.aborted) return fail("\u4EFB\u52A1\u5DF2\u53D6\u6D88", true);
      const message = copied ? "\u63D0\u95EE\u5305\u5DF2\u590D\u5236\uFF0C\u8BF7\u624B\u52A8\u8F6C\u4EA4\u3002" : "\u65E0\u6CD5\u5199\u5165\u526A\u8D34\u677F\uFF0C\u8BF7\u624B\u52A8\u590D\u5236\u4EE5\u4E0B\u5185\u5BB9\u3002";
      return { provider: provider.id, model, status: "clipboard", exitCode: copied ? 0 : 1, output: message + "\n" + packet };
    }
    default:
      return chat({ dataDir, provider, model, system, task, timeoutSec, effort, signal });
  }
}

// src/core/health.ts
async function check(config, providers, env, memberId, signal) {
  const start = Date.now();
  const member2 = config.members.find((m) => m.id === memberId);
  const probe = env.members.find((p) => p.memberId === memberId);
  if (!member2 || !probe) throw new Error("\u627E\u4E0D\u5230\u6307\u5B9A\u6210\u5458");
  const provider = providers.find((p) => p.id === member2.providerId);
  const item = {
    memberId,
    name: member2.name,
    providerId: member2.providerId,
    adapter: probe.adapter,
    model: member2.model,
    ok: false,
    latencyMs: 0,
    message: probe.detail,
    fixHint: probe.fixHint
  };
  if (!provider || !probe.available || probe.adapter === "clipboard") return item;
  try {
    const result = await invokeMember({
      dataDir: env.dataDir,
      member: member2,
      probe,
      provider,
      role: "advisor",
      model: member2.model,
      signal,
      health: true,
      timeoutSec: Math.min(member2.timeoutSec || 45, 45),
      effort: "low",
      system: "Reply briefly.",
      task: "\u53EA\u56DE\u590D OK\uFF0C\u4E0D\u4F7F\u7528\u5DE5\u5177\uFF0C\u4E0D\u8BFB\u5199\u6587\u4EF6\u3002"
    });
    item.model = result.model;
    item.ok = result.status === "ok" && /^OK[.。!！]?$/i.test(result.output.trim());
    item.message = item.ok ? "\u8FDE\u901A\u6B63\u5E38" : result.status === "ok" ? "\u6A21\u578B\u672A\u6309\u9884\u671F\u56DE\u590D OK" : redactSecrets(result.output).slice(0, 240);
  } catch {
    item.message = "\u65E0\u6CD5\u542F\u52A8\u8FDE\u901A\u6027\u68C0\u6D4B";
  }
  item.latencyMs = Date.now() - start;
  item.fixHint = item.ok ? null : "\u8BF7\u68C0\u67E5\u6A21\u578B\u540D\u3001\u670D\u52A1\u5730\u5740\u3001\u767B\u5F55\u51ED\u636E\u548C\u7F51\u7EDC\u8FDE\u63A5";
  return item;
}
async function probeSingleMember(config, dataDir, providers, memberId, signal) {
  return check(config, providers, probeEnvironment(config, dataDir, providers), memberId, signal);
}
async function runHealthCheck(config, dataDir, providers = loadProviderCatalog(dataDir), signal) {
  const env = probeEnvironment(config, dataDir, providers);
  const ids = new Set(Object.values(env.roles).flatMap((r) => r.activeMemberId ? [r.activeMemberId] : []));
  const items = await Promise.all([...ids].map((id) => check(config, providers, env, id, signal)));
  const overallOk = Object.values(env.roles).every((r) => !!r.activeMemberId) && items.every((item) => item.ok);
  return { checkedAt: (/* @__PURE__ */ new Date()).toISOString(), overallOk, items };
}

// src/codex/dashboard-server.ts
var filename = fileURLToPath(import.meta.url);
var DASHBOARD_VERSION = "3.1.1";
var MAX_BODY_BYTES = 512 * 1024;
var MAX_WRITE_BYTES = 16 * 1024;
var MAX_LOGIN_BYTES = 4 * 1024;
var loginInput = external_exports.object({ providerId: cliLoginProvider }).strict();
var emptyInput = external_exports.object({}).strict();
var secretName = external_exports.object({ envName: external_exports.string() }).strict();
var secretInput = secretName.extend({ value: external_exports.string() });
var providerId = external_exports.object({ id: external_exports.string() }).strict();
var BodyTooLarge = class extends Error {
};
var IDLE_TIMEOUT_MS = 30 * 60 * 1e3;
var BOOTSTRAP_TOKEN_TTL_MS = 5 * 60 * 1e3;
var COOKIE_NAME = "m3t_dash_sid";
var ALLOWED_PANEL_TOOLS = /* @__PURE__ */ new Set([
  "app_get_state",
  "app_save_config",
  "app_apply_preset",
  "app_probe_member",
  "app_run_health_check",
  "app_get_run_detail",
  "app_clear_history"
]);
function safeEqual(a, b) {
  const ha = createHash3("sha256").update(a).digest();
  const hb = createHash3("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}
function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    out[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return out;
}
async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  if (Number(req.headers["content-length"]) > maxBytes) {
    req.resume();
    throw new BodyTooLarge("\u8BF7\u6C42\u4F53\u8FC7\u5927");
  }
  return new Promise((resolve6, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new BodyTooLarge("\u8BF7\u6C42\u4F53\u8FC7\u5927"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (size > maxBytes) return;
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (!text && maxBytes === MAX_BODY_BYTES) {
        resolve6({});
        return;
      }
      try {
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          reject(new Error("JSON \u9876\u5C42\u5FC5\u987B\u662F\u5BF9\u8C61"));
          return;
        }
        resolve6(parsed);
      } catch {
        reject(new Error("\u65E0\u6548\u7684 JSON \u8BF7\u6C42\u4F53"));
      }
    });
    req.on("error", reject);
  });
}
function loadDashboardHtml(customPath) {
  for (const candidate of [
    customPath,
    process.env.M3T_APP_HTML,
    join8(dirname3(filename), "dashboard.html"),
    join8(dirname3(filename), "../../dist/dashboard.html")
  ]) {
    if (!candidate) continue;
    try {
      return readFileSync7(candidate, "utf8");
    } catch {
    }
  }
  return '<!doctype html><meta charset="utf-8"><p>\u591A\u6A21\u578B\u534F\u540C\u9762\u677F\u5C1A\u672A\u6784\u5EFA\uFF0C\u8BF7\u5148\u8FD0\u884C npm run build\u3002</p>';
}
function sendJson(res, status, body, extraHeaders = {}) {
  if (res.writableEnded) return;
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": String(Buffer.byteLength(payload)),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    ...extraHeaders
  });
  res.end(payload);
}
function allowedHost(hostHeader, port) {
  if (!hostHeader) return false;
  const normalized = hostHeader.trim().toLowerCase();
  return normalized === `127.0.0.1:${port}` || normalized === `localhost:${port}`;
}
function allowedOrigin(req) {
  return req.headers.origin === "http://" + req.headers.host && req.headers["x-m3t-request"] === "1";
}
var RESERVED_RELAY_ENVS2 = /* @__PURE__ */ new Set([
  ...SENSITIVE_ENV_VARS.map((v) => v.toUpperCase()),
  ...BUILTIN_PROVIDERS.map((p) => p.credentialEnv?.toUpperCase()).filter((v) => !!v)
]);
function saveSubscriptionRelay(dataDir, body) {
  const { secretValue, createOnly, ...entry } = body;
  const fields = [
    "id",
    "label",
    "labelEn",
    "category",
    "adapter",
    "baseUrl",
    "credentialEnv",
    "apiKeyRequired",
    "defaultModel",
    "modelSuggestions"
  ];
  if (typeof entry.label !== "string" || typeof entry.id !== "string" || createOnly !== void 0 && typeof createOnly !== "boolean" || Object.keys(entry).some((key) => !fields.includes(key))) {
    throw new Error("Invalid relay");
  }
  const normalizedId = entry.id.trim().toLowerCase();
  if (secretValue !== void 0) {
    if (typeof entry.credentialEnv !== "string" || typeof secretValue !== "string") throw new Error("Invalid credential");
    validateSecret(entry.credentialEnv, secretValue);
    registerRuntimeSecret(secretValue);
    if (JSON.stringify(entry).includes(JSON.stringify(secretValue))) throw new Error("Credential in public fields");
  }
  return withFileLock(join8(dataDir, "runtime", "relay.lock"), () => {
    const existingCatalog = loadProviderCatalog(dataDir);
    const existingRelay = existingCatalog.find((p) => p.source === "local" && p.id.toLowerCase() === normalizedId);
    if (createOnly === true && existingRelay) {
      throw new Error("Custom relay ID already exists");
    }
    if (typeof entry.credentialEnv === "string" && entry.credentialEnv.trim()) {
      const envName = entry.credentialEnv.trim();
      const envUpper = envName.toUpperCase();
      if (RESERVED_RELAY_ENVS2.has(envUpper)) {
        throw new Error("Custom relay cannot reuse a built-in provider or CLI credential env var");
      }
      if (existingCatalog.some((p) => p.source === "local" && p.id.toLowerCase() !== normalizedId && p.credentialEnv?.toUpperCase() === envUpper)) {
        throw new Error("Custom relay credential env var is already used by another relay");
      }
      if (credentialValue(envName)) {
        throw new Error("Custom relay cannot reuse an existing host environment variable");
      }
      const inVault = getSecretSource(dataDir, envName) === "vault";
      if (!existingRelay && inVault) {
        throw new Error("New custom relay cannot bind an existing vault credential");
      }
      if (existingRelay && typeof entry.baseUrl === "string" && existingRelay.baseUrl !== entry.baseUrl.trim() && existingRelay.credentialEnv?.toUpperCase() === envUpper && secretValue === void 0) {
        throw new Error("Changing a custom relay endpoint requires providing a new credential");
      }
    }
    let wroteSecret = false;
    let hadVaultSecret = false;
    let previousVaultSecret;
    if (typeof entry.credentialEnv === "string" && typeof secretValue === "string") {
      hadVaultSecret = getSecretSource(dataDir, entry.credentialEnv) === "vault";
      if (hadVaultSecret) previousVaultSecret = resolveSecret(dataDir, entry.credentialEnv);
      setSecret(dataDir, entry.credentialEnv, secretValue);
      wroteSecret = true;
    }
    try {
      return saveLocalProvider(dataDir, entry);
    } catch (err) {
      if (wroteSecret && typeof entry.credentialEnv === "string" && typeof secretValue === "string") {
        try {
          if (resolveSecret(dataDir, entry.credentialEnv) === secretValue) {
            if (hadVaultSecret && previousVaultSecret !== void 0) {
              setSecret(dataDir, entry.credentialEnv, previousVaultSecret);
            } else {
              deleteSecret(dataDir, entry.credentialEnv);
            }
          }
        } catch {
        }
      }
      throw err;
    }
  });
}
async function startDashboardServer(opts = {}) {
  const dataDir = resolveDataDir(opts.dataDir);
  const cliLogin = createCliLoginManager(dataDir);
  const idleMs = opts.idleTimeoutMs ?? IDLE_TIMEOUT_MS;
  const adminToken = randomBytes2(32).toString("hex");
  const validBootstrapTokens = /* @__PURE__ */ new Map();
  const validSessions = /* @__PURE__ */ new Map();
  let lastHealthCheck;
  let boundPort = 0;
  const issueBootstrapToken = () => {
    const now = Date.now();
    for (const [k, exp] of validBootstrapTokens.entries()) {
      if (exp <= now) validBootstrapTokens.delete(k);
    }
    const token = randomBytes2(32).toString("hex");
    validBootstrapTokens.set(token, now + BOOTSTRAP_TOKEN_TTL_MS);
    return token;
  };
  const initialBootstrapToken = issueBootstrapToken();
  const buildState = () => {
    const bundle = loadConfigBundle(dataDir);
    const providers = loadProviderCatalog(dataDir);
    const env = probeEnvironment(bundle.config, dataDir, providers);
    return {
      ...bundle,
      providers,
      presets: TEAM_PRESETS,
      env,
      recentRuns: listRuns(dataDir, 50, bundle.config.security.redactSecrets),
      lastHealthCheck
    };
  };
  let idleTimer;
  const resetIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    if (idleMs > 0) {
      idleTimer = setTimeout(() => {
        void closeServer();
      }, idleMs);
      idleTimer.unref();
    }
  };
  const expectedRevisionSchema = external_exports.string().min(1).optional();
  async function dispatchPanelTool(name, args) {
    if (!ALLOWED_PANEL_TOOLS.has(name)) {
      return { status: 403, result: { isError: true, content: [{ type: "text", text: "\u7981\u6B62\u8C03\u7528\u975E\u9762\u677F\u5DE5\u5177" }] } };
    }
    const loadSettings = () => ({ config: loadConfig(dataDir), dataDir, providers: loadProviderCatalog(dataDir) });
    const ok = (text, structuredContent) => ({
      status: 200,
      result: { content: [{ type: "text", text }], structuredContent }
    });
    const fail = (text, structuredContent = {}) => ({
      status: 200,
      result: { isError: true, content: [{ type: "text", text }], structuredContent }
    });
    try {
      switch (name) {
        case "app_get_state":
          return ok("\u9762\u677F\u5DF2\u66F4\u65B0", buildState());
        case "app_save_config": {
          const expectedRevision = expectedRevisionSchema.parse(args.expectedRevision);
          saveConfig(dataDir, args.config, { expectedRevision });
          lastHealthCheck = void 0;
          return ok("\u914D\u7F6E\u5DF2\u4FDD\u5B58", buildState());
        }
        case "app_apply_preset": {
          const presetId = presetSchema.parse(args.presetId);
          const expectedRevision = expectedRevisionSchema.parse(args.expectedRevision);
          applyTeamPreset(dataDir, presetId, expectedRevision);
          lastHealthCheck = void 0;
          return ok("\u9884\u8BBE\u5DF2\u5E94\u7528", buildState());
        }
        case "app_probe_member": {
          const memberId = memberIdSchema.parse(args.memberId);
          const { config, providers } = loadSettings();
          if (!config.members.some((m) => m.id === memberId)) return fail("\u627E\u4E0D\u5230\u6307\u5B9A\u6210\u5458");
          const item = await probeSingleMember(config, dataDir, providers, memberId);
          return ok(item.message, item);
        }
        case "app_run_health_check": {
          const { config, providers } = loadSettings();
          lastHealthCheck = await runHealthCheck(config, dataDir, providers);
          return ok(lastHealthCheck.overallOk ? "\u81EA\u68C0\u901A\u8FC7" : "\u90E8\u5206\u901A\u9053\u4E0D\u53EF\u7528", lastHealthCheck);
        }
        case "app_get_run_detail": {
          const id = external_exports.string().min(1).parse(args.id);
          const redact = loadConfig(dataDir).security.redactSecrets;
          const detail = getRunDetail(dataDir, id, redact);
          if (!detail) return fail("\u672A\u627E\u5230\u8BE5\u8BB0\u5F55");
          return ok("\u5DF2\u8BFB\u53D6\u8FD0\u884C\u8BE6\u60C5", detail);
        }
        case "app_clear_history": {
          if (args.confirm !== true) {
            return fail("\u8BF7\u663E\u5F0F\u786E\u8BA4\uFF08confirm: true\uFF09\u540E\u518D\u6E05\u7A7A\u5386\u53F2\u8BB0\u5F55", { ok: false });
          }
          clearHistory(dataDir);
          return ok("\u5386\u53F2\u5DF2\u6E05\u7A7A", { ok: true });
        }
        default:
          return { status: 403, result: { isError: true, content: [{ type: "text", text: "\u672A\u77E5\u9762\u677F\u5DE5\u5177" }] } };
      }
    } catch (error) {
      return fail(redactSecrets(error instanceof Error ? error.message : String(error)));
    }
  }
  const runtimeDir = join8(dataDir, "runtime");
  const runtimeFile = join8(runtimeDir, "dashboard.json");
  async function handleSubscriptionRequest(path, method, body) {
    if (path === "/api/cli-login") {
      const { providerId: providerId2 } = loginInput.parse(body);
      const login = await cliLogin.start(providerId2);
      lastHealthCheck = void 0;
      return { ok: true, login, state: buildState() };
    }
    if (path === "/api/cli-login-status") {
      emptyInput.parse(body);
      const login = cliLogin.getStatus();
      const state = buildState();
      const discovery = await discoverLocalSubscriptions(dataDir, state.config, state.providers);
      return { ok: true, login, state, discovery };
    }
    if (path === "/api/discover") {
      emptyInput.parse(body);
      const discovery = await discoverLocalSubscriptions(dataDir, loadConfig(dataDir), loadProviderCatalog(dataDir));
      return { ok: true, discovery };
    }
    let result;
    if (path === "/api/secret" && method === "POST") {
      const { envName, value } = secretInput.parse(body);
      setSecret(dataDir, envName, value);
      result = { envName, source: "vault" };
    } else if (path === "/api/secret") {
      const { envName } = secretName.parse(body);
      deleteSecret(dataDir, envName);
      result = { envName };
    } else if (method === "POST") {
      const provider = saveSubscriptionRelay(dataDir, body);
      result = { providerId: provider.id };
    } else {
      const { id } = providerId.parse(body);
      removeLocalProvider(dataDir, id);
      result = { id };
    }
    lastHealthCheck = void 0;
    return { ok: true, ...result, state: buildState() };
  }
  async function handleRequest(req, res) {
    if (!allowedHost(req.headers.host, boundPort)) {
      sendJson(res, 403, { error: "Forbidden Host" });
      return;
    }
    let url;
    try {
      url = new URL(req.url ?? "/", `http://127.0.0.1:${boundPort}`);
    } catch {
      sendJson(res, 400, { error: "Malformed URL" });
      return;
    }
    const path = url.pathname;
    const method = (req.method ?? "GET").toUpperCase();
    if (method === "GET" && path === "/healthz") {
      sendJson(res, 200, { ok: true, host: "codex-dashboard", pid: process.pid, version: DASHBOARD_VERSION });
      return;
    }
    if (method === "GET" && (path === "/" || path === "/index.html")) {
      const nonce = randomBytes2(16).toString("base64");
      const rawHtml = loadDashboardHtml(opts.htmlPath);
      const html = rawHtml.replace("<style>", `<style nonce="${nonce}">`).replace(
        "<script>",
        `<script nonce="${nonce}">window.__M3T_HTTP_MODE__=true;</script>
    <script nonce="${nonce}">`
      );
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": String(Buffer.byteLength(html)),
        "Cache-Control": "no-store",
        "X-Frame-Options": "DENY",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}' 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`
      });
      res.end(html);
      return;
    }
    if (method === "POST" && path === "/api/auth") {
      if (!allowedOrigin(req)) {
        sendJson(res, 403, { error: "Invalid origin or missing header" });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" });
        return;
      }
      const token = typeof body.token === "string" ? body.token.trim() : "";
      const cookies = parseCookies(req.headers.cookie);
      const existingSid = cookies[COOKIE_NAME];
      const existing = existingSid ? validSessions.get(existingSid) : void 0;
      const providedProof = typeof req.headers["x-m3t-proof"] === "string" ? req.headers["x-m3t-proof"].trim() : "";
      if (token) {
        const now = Date.now();
        let matchedKey;
        for (const [candidate, exp] of validBootstrapTokens.entries()) {
          if (exp > now && safeEqual(candidate, token)) {
            matchedKey = candidate;
            break;
          }
        }
        if (!matchedKey) {
          sendJson(res, 401, { error: "\u8BA4\u8BC1\u4EE4\u724C\u65E0\u6548\u6216\u5DF2\u8FC7\u671F\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u9762\u677F" });
          return;
        }
        validBootstrapTokens.delete(matchedKey);
        if (existingSid) validSessions.delete(existingSid);
        const sid = randomBytes2(32).toString("hex");
        const proof = randomBytes2(32).toString("hex");
        validSessions.set(sid, { proof, origin: req.headers.origin });
        resetIdleTimer();
        sendJson(
          res,
          200,
          { ok: true, proof },
          { "Set-Cookie": `${COOKIE_NAME}=${sid}; HttpOnly; SameSite=Strict; Path=/` }
        );
        return;
      }
      if (existing && existing.origin === req.headers.origin && providedProof && safeEqual(existing.proof, providedProof)) {
        resetIdleTimer();
        sendJson(res, 200, { ok: true, proof: existing.proof });
        return;
      }
      sendJson(res, 401, { error: "\u7F3A\u5C11\u6709\u6548\u8BA4\u8BC1\u4EE4\u724C\uFF0C\u8BF7\u56DE\u5230 Codex \u91CD\u65B0\u8C03\u7528 open_dashboard" });
      return;
    }
    if (method === "POST" && path === "/api/issue-token") {
      const auth = req.headers.authorization?.replace(/^Bearer\s+/i, "").trim() ?? "";
      if (!auth || !safeEqual(auth, adminToken)) {
        sendJson(res, 401, { error: "Unauthorized" });
        return;
      }
      resetIdleTimer();
      sendJson(res, 200, { ok: true, token: issueBootstrapToken() });
      return;
    }
    if (method === "POST" && path === "/shutdown") {
      const auth = req.headers.authorization?.replace(/^Bearer\s+/i, "").trim() ?? "";
      if (!auth || !safeEqual(auth, adminToken)) {
        sendJson(res, 401, { error: "Unauthorized" });
        return;
      }
      sendJson(res, 200, { ok: true });
      setTimeout(() => void closeServer(), 20);
      return;
    }
    const write = (method === "POST" || method === "DELETE") && (path === "/api/secret" || path === "/api/provider");
    const discover = method === "POST" && path === "/api/discover";
    const login = method === "POST" && (path === "/api/cli-login" || path === "/api/cli-login-status");
    const broker = write || discover || login;
    if (broker || method === "POST" && path === "/api/tool") {
      if (!allowedOrigin(req)) {
        sendJson(res, 403, { error: "Forbidden origin" });
        return;
      }
      const cookies = parseCookies(req.headers.cookie);
      const sid = cookies[COOKIE_NAME];
      const session = sid ? validSessions.get(sid) : void 0;
      const providedProof = typeof req.headers["x-m3t-proof"] === "string" ? req.headers["x-m3t-proof"].trim() : "";
      if (!session || session.origin !== req.headers.origin || !providedProof || !safeEqual(session.proof, providedProof)) {
        sendJson(res, 401, { error: "\u672A\u8BA4\u8BC1\u4F1A\u8BDD\u6216\u4F1A\u8BDD\u8BC1\u660E\u65E0\u6548\uFF0C\u8BF7\u91CD\u65B0\u4ECE Codex \u6253\u5F00\u9762\u677F" });
        return;
      }
      if (broker && !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"] ?? "")) {
        sendJson(res, 415, { error: "Expected application/json" });
        return;
      }
      resetIdleTimer();
      let body;
      try {
        body = await readJsonBody(req, login ? MAX_LOGIN_BYTES : broker ? MAX_WRITE_BYTES : MAX_BODY_BYTES);
      } catch (err) {
        sendJson(res, err instanceof BodyTooLarge ? 413 : 400, { error: "Invalid request body" });
        return;
      }
      getVaultBackendInfo(dataDir);
      if (broker) {
        try {
          const result2 = await handleSubscriptionRequest(path, method, body);
          sendJson(res, 200, redactStructured(result2));
        } catch (err) {
          if (err instanceof CliLoginBusyError) sendJson(res, 409, { error: err.message });
          else sendJson(res, 400, { error: "Invalid subscription request or unavailable storage" });
        }
        return;
      }
      const name = typeof body.name === "string" ? body.name : "";
      const args = body.arguments && typeof body.arguments === "object" && !Array.isArray(body.arguments) ? body.arguments : {};
      const { status, result } = await dispatchPanelTool(name, args);
      sendJson(res, status, redactStructured(result));
      return;
    }
    sendJson(res, 404, { error: "Not found" });
  }
  const server = createServer((req, res) => {
    void handleRequest(req, res).catch((err) => {
      sendJson(res, 500, { error: redactSecrets(err instanceof Error ? err.message : "Internal server error") });
    });
  });
  let closed = false;
  const closeServer = async () => {
    if (closed) return;
    closed = true;
    cliLogin.dispose();
    if (idleTimer) clearTimeout(idleTimer);
    if (opts.writeRuntimeFile) {
      try {
        const current = JSON.parse(readFileSync7(runtimeFile, "utf8"));
        if (current.pid === process.pid && current.port === boundPort) {
          rmSync6(runtimeFile, { force: true });
        }
      } catch {
      }
    }
    await new Promise((resolve6) => {
      server.close(() => resolve6());
      server.closeAllConnections?.();
    });
  };
  await new Promise((resolve6, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve6());
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") {
    await closeServer();
    throw new Error("\u65E0\u6CD5\u7ED1\u5B9A 127.0.0.1 \u7AEF\u53E3");
  }
  boundPort = addr.port;
  resetIdleTimer();
  if (opts.writeRuntimeFile) {
    ensurePrivateDirectory(runtimeDir);
    const info = {
      pid: process.pid,
      port: boundPort,
      adminToken,
      startedAt: (/* @__PURE__ */ new Date()).toISOString(),
      version: DASHBOARD_VERSION
    };
    writePrivateAtomic(runtimeFile, JSON.stringify(info, null, 2) + "\n");
  }
  return {
    server,
    port: boundPort,
    baseUrl: `http://127.0.0.1:${boundPort}/`,
    bootstrapToken: initialBootstrapToken,
    adminToken,
    issueBootstrapToken,
    close: closeServer
  };
}
function spawnDetachedSafe(command, args, opts = {}) {
  return new Promise((resolve6) => {
    try {
      const child = spawn3(command, args, {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        shell: false,
        env: opts.env
      });
      let settled = false;
      child.once("error", () => {
        if (!settled) {
          settled = true;
          resolve6(false);
        }
      });
      child.once("spawn", () => {
        if (!settled) {
          settled = true;
          child.unref();
          resolve6(true);
        }
      });
    } catch {
      resolve6(false);
    }
  });
}
function openInBrowser(url) {
  if (process.platform === "win32") {
    return spawnDetachedSafe("rundll32.exe", ["url.dll,FileProtocolHandler", url]);
  }
  const opener = process.platform === "darwin" ? "open" : "xdg-open";
  return spawnDetachedSafe(opener, [url]);
}

// src/codex/dashboard-cli.ts
var cliFilename = fileURLToPath2(import.meta.url);
async function main(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stderr.write("Usage: node dashboard-server.mjs [--data-dir <dir>] [--open]\n");
    return;
  }
  let dataDir;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--data-dir") dataDir = argv[i + 1];
    else if (argv[i].startsWith("--data-dir=")) dataDir = argv[i].slice("--data-dir=".length);
  }
  const started = await startDashboardServer({ dataDir, writeRuntimeFile: true });
  const openUrl = `${started.baseUrl}#t=${started.bootstrapToken}`;
  if (argv.includes("--open")) {
    await openInBrowser(openUrl);
  }
  process.stderr.write(`[multi-model-team] dashboard listening on ${started.baseUrl}
`);
  const stop = () => void started.close().finally(() => process.exit(0));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
if (process.argv[1] && existsSync5(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(cliFilename)) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(redactSecrets(String(error)) + "\n");
    process.exitCode = 1;
  });
}
