#pragma once
#include <cmath>
#include "tiny/detail/config.hpp"

namespace tiny {

template <typename T, int N = 3>
class TINY_API Vec {
 public:
  T data[N];
  T norm() const;
};

using Vec3 = Vec<double>;
inline constexpr double EPS = 1e-9;

template <typename T>
T dot(const Vec<T>& a, const Vec<T>& b) {
  return a.data[0] * b.data[0];
}

}  // namespace tiny

#include "tiny/detail/vec.inl"
