#include <coroutine>
#include <utility>

template<class P>
struct Job {
    using promise_type = P;
    std::coroutine_handle<P> handle;

    explicit Job(std::coroutine_handle<P> h) : handle(h) {}
    Job(Job&& other) noexcept : handle(std::exchange(other.handle, {})) {}
    Job(const Job&) = delete;
    ~Job() { if (handle) handle.destroy(); }
};

template<class P>
struct PromiseBase {
    int result = -1;
    Job<P> get_return_object() {
        return Job<P>{std::coroutine_handle<P>::from_promise(static_cast<P&>(*this))};
    }
    std::suspend_always initial_suspend() noexcept { return {}; }
    std::suspend_always final_suspend() noexcept { return {}; }
    void unhandled_exception() noexcept { result = -77; }
};

struct NumberPromise : PromiseBase<NumberPromise> {
    void return_value(int value) { result = value; }
};
using Task = Job<NumberPromise>;

template<class P>
bool completes(Job<P> job, int expected, int expectedSteps = 1) {
    if (!job.handle || job.handle.done() || job.handle.promise().result != -1) return false;
    for (int step = 0; step < expectedSteps; ++step) {
        if (job.handle.done()) return false;
        job.handle.resume();
    }
    return job.handle.done() && job.handle.promise().result == expected;
}
