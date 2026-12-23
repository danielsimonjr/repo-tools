/**
 * The headers of the C and C++ standard libraries (C23 and C++26). An include of one of these names
 * that no file of the repository gives is a standard header, not an external one.
 */

const C_HEADERS =
  "assert complex ctype errno fenv float inttypes iso646 limits locale math setjmp signal stdalign " +
  "stdarg stdatomic stdbit stdbool stdckdint stddef stdint stdio stdlib stdmchar stdnoreturn string " +
  "tgmath threads time uchar wchar wctype";

const CPP_HEADERS =
  "algorithm any array atomic barrier bit bitset cassert ccomplex cctype cerrno cfenv cfloat charconv " +
  "chrono cinttypes ciso646 climits clocale cmath codecvt compare complex concepts condition_variable " +
  "contracts coroutine csetjmp csignal cstdalign cstdarg cstdbool cstddef cstdint cstdio cstdlib " +
  "cstring ctgmath ctime cuchar cwchar cwctype debugging deque exception execution expected filesystem " +
  "flat_map flat_set format forward_list fstream functional future generator hazard_pointer hive " +
  "initializer_list inplace_vector iomanip ios iosfwd iostream istream iterator latch limits linalg " +
  "list locale map mdspan memory memory_resource mutex new numbers numeric optional ostream print " +
  "queue random ranges ratio rcu regex scoped_allocator semaphore set shared_mutex simd " +
  "source_location span spanstream sstream stack stacktrace stdexcept stdfloat stop_token streambuf " +
  "string string_view strstream syncstream system_error text_encoding thread tuple type_traits " +
  "typeindex typeinfo unordered_map unordered_set utility valarray variant vector version";

/** Each standard header, as an include names it. */
export const CPP_STANDARD_HEADERS: ReadonlySet<string> = new Set([
  ...C_HEADERS.split(" ").map((name) => `${name}.h`),
  ...CPP_HEADERS.split(" "),
]);
